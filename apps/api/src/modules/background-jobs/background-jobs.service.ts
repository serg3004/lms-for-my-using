import { ConflictException, Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { BACKGROUND_JOB_BACKEND } from './background-job.backend.js';
import type { BackgroundJobBackend } from './background-job.backend.js';
import type {
  BackgroundJobData,
  BackgroundJobHandler,
  EnqueuedBackgroundJob,
  EnqueueBackgroundJobOptions,
  JobContract,
  RecurringBackgroundJobOptions,
} from './background-jobs.types.js';
import type { BackgroundJob } from './background-jobs.types.js';
import { QuarantinedJobError, withTimeout } from './job-errors.js';
import { getTelemetryContext, resolveRequestId, runWithTelemetryContext } from '../../common/telemetry/telemetry-context.js';

const DEFAULT_ATTEMPTS = 5;
const DEFAULT_BACKOFF_MS = 1_000;
const DEFAULT_CONTRACT: Required<JobContract> = {
  version: 1, oldestVersion: 1, timeoutMs: 5 * 60_000, attempts: DEFAULT_ATTEMPTS, backoffMs: DEFAULT_BACKOFF_MS,
};

@Injectable()
export class BackgroundJobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BackgroundJobsService.name);
  private readonly handlers = new Map<string, { handler: BackgroundJobHandler; contract: Required<JobContract> }>();
  private readonly recurringJobs = new Map<string, {
    name: string;
    data: BackgroundJobData;
    options: Required<RecurringBackgroundJobOptions>;
  }>();

  constructor(@Inject(BACKGROUND_JOB_BACKEND) private readonly backend: BackgroundJobBackend) {}

  registerHandler(name: string, handler: BackgroundJobHandler, contract: JobContract = {}): void {
    if (this.handlers.has(name)) throw new ConflictException(`Background job handler "${name}" is already registered`);
    this.handlers.set(name, { handler, contract: { ...DEFAULT_CONTRACT, ...contract } });
  }

  registerRecurring(
    name: string,
    data: BackgroundJobData,
    options: RecurringBackgroundJobOptions,
  ): void {
    if (this.recurringJobs.has(options.schedulerId)) {
      throw new ConflictException(`Background job scheduler "${options.schedulerId}" is already registered`);
    }
    this.recurringJobs.set(options.schedulerId, {
      name,
      data,
      options: {
        schedulerId: options.schedulerId,
        everyMs: options.everyMs,
        attempts: options.attempts ?? DEFAULT_ATTEMPTS,
        backoffMs: options.backoffMs ?? DEFAULT_BACKOFF_MS,
      },
    });
  }

  enqueue(
    name: string,
    data: BackgroundJobData,
    options: EnqueueBackgroundJobOptions,
  ): Promise<EnqueuedBackgroundJob> {
    const contract = this.handlers.get(name)?.contract ?? DEFAULT_CONTRACT;
    return this.backend.enqueue(name, data, {
      idempotencyKey: options.idempotencyKey,
      version: options.version ?? contract.version,
      attempts: options.attempts ?? contract.attempts,
      backoffMs: options.backoffMs ?? contract.backoffMs,
      telemetryContext: options.telemetryContext ?? getTelemetryContext() ?? { requestId: resolveRequestId(undefined) },
    });
  }

  async getResult(name: string, id: string) {
    return await this.backend.getResult?.(name, id) ?? null;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (process.env['BACKGROUND_JOBS_RUN_WORKER'] !== 'true') return;
    await this.backend.start((job) => this.run(job));
    for (const recurring of this.recurringJobs.values()) {
      await this.backend.upsertRecurring(recurring.name, recurring.data, recurring.options);
    }
  }

  getOperationalStatus() {
    return this.backend.getOperationalStatus();
  }

  async listFailed() {
    return await this.backend.listFailed?.() ?? [];
  }

  async retry(id: string) {
    return await this.backend.retry?.(id) ?? false;
  }

  async discard(id: string) {
    return await this.backend.discard?.(id) ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.backend.close();
  }

  private run(job: BackgroundJob) {
    const registered = this.handlers.get(job.name);
    // During a rolling update or after a rollback a worker can meet a job that another release queued.
    if (!registered) throw new QuarantinedJobError('unknown_job');
    const { handler, contract } = registered;
    const version = this.isRecurring(job.name) ? contract.version : job.version ?? 1;
    if (version < contract.oldestVersion || version > contract.version) throw new QuarantinedJobError('unsupported_version');
    const execute = async () => {
      const result = await withTimeout(handler(job), contract.timeoutMs);
      this.logger.debug({ jobId: job.id }, 'Background job completed');
      return result;
    };
    return job.telemetryContext ? runWithTelemetryContext(job.telemetryContext, execute) : execute();
  }

  private isRecurring(name: string): boolean {
    return [...this.recurringJobs.values()].some((recurring) => recurring.name === name);
  }
}
