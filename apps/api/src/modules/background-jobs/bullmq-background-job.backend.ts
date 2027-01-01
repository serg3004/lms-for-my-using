import { Logger } from '@nestjs/common';
import { Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { createHash } from 'node:crypto';
import { jobs, queueDepth, redisErrors, retryExhausted } from '../../common/observability/metrics.js';

import type { BackgroundJobBackend } from './background-job.backend.js';
import { toBackgroundJob } from './background-job.backend.js';
import { failureReason, QuarantinedJobError } from './job-errors.js';
import type {
  BackgroundJobData,
  BackgroundJobHandler,
  BackgroundJobResult,
  EnqueuedBackgroundJob,
  EnqueueBackgroundJobOptions,
  FailedBackgroundJob,
  RecurringBackgroundJobOptions,
} from './background-jobs.types.js';
type StoredJob = { data: BackgroundJobData; idempotencyKey: string; version?: number; telemetryContext?: { requestId: string } };

const FAILED_LIST_LIMIT = 1_000;
const RESULT_LIFETIME_MS = 24 * 60 * 60_000;
/** Exponential growth with a random half, so that a burst of failed jobs does not retry in one instant. */
const backoff = (delay: number) => ({ type: 'exponential' as const, delay, jitter: 0.5 });

export class BullMqBackgroundJobBackend implements BackgroundJobBackend {
  private readonly logger = new Logger(BullMqBackgroundJobBackend.name);
  private readonly queue: Queue<StoredJob>;
  private readonly deadLetterQueue: Queue<StoredJob & { sourceJobId: string; failedReason: string }>;
  private worker: Worker<StoredJob> | null = null;
  constructor(
    private readonly redisUrl: string,
    private readonly queueName = process.env['BACKGROUND_JOBS_QUEUE'] ?? 'lms-background-jobs',
    private readonly concurrency = Number(process.env['BACKGROUND_JOBS_CONCURRENCY'] ?? 5),
  ) {
    const connection = { url: this.redisUrl };
    this.queue = new Queue<StoredJob>(queueName, { connection });
    this.deadLetterQueue = new Queue(`${queueName}-dead-letter`, { connection });
  }
  async start(processor: BackgroundJobHandler): Promise<void> {
    if (this.worker) return;
    this.worker = new Worker<StoredJob>(
      this.queueName,
      async (job) => this.process(processor, job),
      { connection: { url: this.redisUrl }, concurrency: this.concurrency },
    );
    this.worker.on('failed', (job, error) => {
      if (job) jobs.inc({ name: job.name, outcome: 'failed' });
      if (!job || (job.attemptsMade < (job.opts.attempts ?? 1) && error.name !== 'UnrecoverableError')) return;
      retryExhausted.inc({ name: job.name });
      this.logger.error(`Background job ${job.id ?? 'unknown'} exhausted retries`, error.stack);
      void this.moveToDeadLetter(job, error).catch((deadLetterError: unknown) => {
        this.logger.error('Failed to persist dead-letter job', deadLetterError);
      });
    });
    this.worker.on('completed', (job) => {
      jobs.inc({ name: job.name, outcome: 'completed' });
      void this.updateDepth();
    });
    this.worker.on('error', (error) => {
      redisErrors.inc({ component: 'background_jobs' });
      this.logger.error('Background worker error', error.stack);
    });
    await this.worker.waitUntilReady();
  }
  async enqueue(
    name: string,
    data: BackgroundJobData,
    options: Required<EnqueueBackgroundJobOptions>,
  ): Promise<EnqueuedBackgroundJob> {
    const id = createHash('sha256').update(`${name}:${options.idempotencyKey}`).digest('hex');
    const existing = await this.queue.getJob(id);
    if (existing) return { id, deduplicated: true };
    const stored = { data, idempotencyKey: options.idempotencyKey, version: options.version, telemetryContext: options.telemetryContext };
    await this.queue.add(name, stored, {
      jobId: id,
      attempts: options.attempts,
      backoff: backoff(options.backoffMs),
      removeOnComplete: { age: 24 * 60 * 60, count: 10_000 },
      removeOnFail: false,
    });
    jobs.inc({ name, outcome: 'enqueued' });
    await this.updateDepth();
    return { id, deduplicated: false };
  }
  async upsertRecurring(
    name: string,
    data: BackgroundJobData,
    options: Required<RecurringBackgroundJobOptions>,
  ): Promise<void> {
    await this.queue.upsertJobScheduler(
      options.schedulerId,
      { every: options.everyMs },
      {
        name,
        data: { data, idempotencyKey: options.schedulerId },
        opts: {
          attempts: options.attempts,
          backoff: backoff(options.backoffMs),
          removeOnComplete: { age: 24 * 60 * 60, count: 10_000 },
          removeOnFail: false,
        },
      },
    );
  }
  async close(): Promise<void> {
    await this.worker?.close();
    await Promise.all([this.queue.close(), this.deadLetterQueue.close()]);
  }

  async getResult(name: string, id: string): Promise<BackgroundJobResult | null> {
    const job = await this.queue.getJob(id);
    if (!job || job.name !== name || Date.now() - job.timestamp >= RESULT_LIFETIME_MS) return null;
    const state = await job.getState();
    return {
      data: job.data.data,
      state: state === 'completed' || state === 'failed' ? state : 'pending',
      result: state === 'completed' ? job.returnvalue : undefined,
      expiresAt: new Date(job.timestamp + RESULT_LIFETIME_MS),
    };
  }

  async getOperationalStatus() {
    const [counts, deadLetterCounts] = await Promise.all([
      this.queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
      this.deadLetterQueue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed'),
    ]);
    const status = {
      status: 'ok' as const,
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      delayed: counts.delayed ?? 0,
      failed: counts.failed ?? 0,
      deadLetter: Object.values(deadLetterCounts).reduce((total, count) => total + count, 0),
      oldestWaitingSeconds: await this.oldestWaitingSeconds(),
    };
    for (const state of ['waiting', 'active', 'delayed', 'failed'] as const) {
      queueDepth.set({ queue: 'background', state }, status[state]);
    }
    queueDepth.set({ queue: 'dead_letter', state: 'total' }, status.deadLetter);
    return status;
  }

  async listFailed(): Promise<FailedBackgroundJob[]> {
    const failed = await this.queue.getFailed(0, FAILED_LIST_LIMIT - 1);
    return failed.map((job) => ({
      id: job.id ?? 'unknown',
      name: job.name,
      data: job.data.data,
      attemptsMade: job.attemptsMade,
      failedAt: job.finishedOn ? new Date(job.finishedOn) : null,
      reason: failureReason(job.failedReason ?? ''),
      requestId: job.data.telemetryContext?.requestId ?? null,
    }));
  }

  async retry(id: string): Promise<boolean> {
    const job = await this.failedJob(id);
    if (!job) return false;
    await job.retry('failed', { resetAttemptsMade: true });
    // A second failure must be recorded again, and the record is keyed by the job id.
    await this.deadLetterQueue.remove(`dead-${id}`);
    return true;
  }

  async discard(id: string): Promise<boolean> {
    const job = await this.failedJob(id);
    if (!job) return false;
    await job.remove();
    await this.deadLetterQueue.remove(`dead-${id}`);
    return true;
  }

  private async failedJob(id: string): Promise<Job<StoredJob> | null> {
    const job = await this.queue.getJob(id);
    return job && (await job.getState()) === 'failed' ? job : null;
  }

  private async process(processor: BackgroundJobHandler, job: Job<StoredJob>) {
    const { data, version, telemetryContext } = job.data;
    try {
      return await processor(toBackgroundJob(job.id, job.name, data, { attemptsMade: job.attemptsMade, version, telemetryContext }));
    } catch (error) {
      if (error instanceof QuarantinedJobError) throw new UnrecoverableError(error.message);
      throw error;
    }
  }

  private async oldestWaitingSeconds(): Promise<number> {
    const [oldest] = await this.queue.getWaiting(0, 0);
    return oldest ? Math.max(0, Math.round((Date.now() - oldest.timestamp) / 1_000)) : 0;
  }

  private async moveToDeadLetter(job: Job<StoredJob>, error: Error): Promise<void> {
    await this.deadLetterQueue.add(job.name, {
      ...job.data,
      sourceJobId: job.id ?? 'unknown',
      failedReason: error.message,
    }, { jobId: `dead-${job.id ?? 'unknown'}`, removeOnComplete: false, removeOnFail: false });
    await this.getOperationalStatus();
  }
  private async updateDepth(): Promise<void> {
    try {
      const counts = await this.queue.getJobCounts('waiting', 'delayed');
      queueDepth.set({ queue: 'background', state: 'waiting' }, counts.waiting ?? 0);
      queueDepth.set({ queue: 'background', state: 'delayed' }, counts.delayed ?? 0);
    } catch {
      redisErrors.inc({ component: 'background_jobs' });
    }
  }
}
