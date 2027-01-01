import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { AuditLogService } from '../audit-log/public.js';
import { BackgroundJobsService, type FailedBackgroundJob } from '../background-jobs/public.js';
import { OutboxService } from '../outbox/public.js';
import type { JobSource, ProblemJob } from './job-monitor.types.js';

type Operator = { id: string; organizationId: string };

/** The organization a job works for; recurring sweeps have none. */
function jobOrganization(job: FailedBackgroundJob): string | undefined {
  const actor = job.data['actor'] as { organizationId?: unknown } | undefined;
  const organizationId = job.data['organizationId'] ?? actor?.organizationId;
  return typeof organizationId === 'string' ? organizationId : undefined;
}

const ACTIONS = {
  retry: { action: 'background_job.retried', summary: 'Ran a failed background job again' },
  discard: { action: 'background_job.discarded', summary: 'Removed a failed background job without running it' },
} as const;

/**
 * What an administrator sees about background work and may do with it. Only names, times and reason words leave the server:
 * job data and error texts can hold addresses and messages of people.
 */
@Injectable()
export class JobMonitorService {
  constructor(
    private readonly jobs: BackgroundJobsService,
    private readonly outbox: OutboxService,
    private readonly auditLog: AuditLogService,
  ) {}

  async overview(organizationId: string) {
    const [queue, failed, dead, outbox] = await Promise.all([
      this.queueState(),
      this.failedJobs(organizationId),
      this.outbox.listDead(organizationId),
      this.outbox.getMetrics(),
    ]);
    const items: ProblemJob[] = [
      ...failed.map((job): ProblemJob => ({
        source: 'queue', id: job.id, name: job.name, reason: job.reason, attempts: job.attemptsMade,
        failedAt: job.failedAt, requestId: job.requestId,
      })),
      ...dead.map((event): ProblemJob => ({
        source: 'outbox', id: event.id, name: event.topic, reason: 'not_queued', attempts: event.attempts,
        failedAt: event.deadAt, requestId: event.correlationId,
      })),
    ];
    return {
      queue,
      outbox: { pending: outbox.unpublishedCount, oldestSeconds: Math.round(outbox.lagMilliseconds / 1_000) },
      items,
    };
  }

  retry(source: JobSource, id: string, operator: Operator) {
    return this.act('retry', source, id, operator);
  }

  discard(source: JobSource, id: string, operator: Operator) {
    return this.act('discard', source, id, operator);
  }

  private async act(kind: keyof typeof ACTIONS, source: JobSource, id: string, operator: Operator) {
    const name = source === 'queue' ? await this.actOnJob(kind, id, operator) : await this.actOnEvent(kind, id, operator);
    await this.auditLog.record({
      organizationId: operator.organizationId,
      actorId: operator.id,
      ...ACTIONS[kind],
      targetType: 'background_job',
      // A queue job id is a hash, not a database id.
      metadata: { source, jobId: id, ...(name ? { name } : {}) },
    });
    return { accepted: true as const };
  }

  private async actOnJob(kind: keyof typeof ACTIONS, id: string, { organizationId }: Operator): Promise<string> {
    const job = (await this.failedJobs(organizationId)).find((item) => item.id === id);
    if (!job) throw new NotFoundException('Failed job not found');
    if (!(await this.jobs[kind](id))) throw new ConflictException('The job is no longer failed');
    return job.name;
  }

  private async actOnEvent(kind: keyof typeof ACTIONS, id: string, { organizationId }: Operator): Promise<undefined> {
    const done = kind === 'retry' ? await this.outbox.retryDead(id, organizationId) : await this.outbox.discardDead(id, organizationId);
    if (!done) throw new NotFoundException('Event not found');
    return undefined;
  }

  private async failedJobs(organizationId: string) {
    const failed = await this.jobs.listFailed().catch(() => []);
    return failed.filter((job) => (jobOrganization(job) ?? organizationId) === organizationId);
  }

  /** The screen must open while the queue is down: that is when it is needed. */
  private async queueState() {
    try {
      const { status, waiting, active, delayed, oldestWaitingSeconds } = await this.jobs.getOperationalStatus();
      return { status, waiting, active, delayed, oldestWaitingSeconds: oldestWaitingSeconds ?? 0 };
    } catch {
      return { status: 'unavailable' as const, waiting: 0, active: 0, delayed: 0, oldestWaitingSeconds: 0 };
    }
  }
}
