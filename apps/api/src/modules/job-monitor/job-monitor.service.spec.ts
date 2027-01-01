import { jest } from '@jest/globals';

import type { AuditLogService } from '../audit-log/public.js';
import type { BackgroundJobsService, FailedBackgroundJob } from '../background-jobs/public.js';
import type { OutboxService } from '../outbox/public.js';
import { JobMonitorService } from './job-monitor.service.js';

const operator = { id: 'admin-1', organizationId: 'org-1' };
const job = (id: string, data: Record<string, unknown>): FailedBackgroundJob => ({
  id, name: 'assessment.export', data, attemptsMade: 5, failedAt: new Date('2027-01-01T00:00:00Z'), reason: 'error', requestId: 'request-1',
});

function harness() {
  const jobs = {
    listFailed: jest.fn(async () => [
      job('own', { organizationId: 'org-1', message: 'private text' }),
      job('own-actor', { actor: { organizationId: 'org-1' } }),
      job('sweep', {}),
      job('foreign', { organizationId: 'org-2' }),
    ]),
    getOperationalStatus: jest.fn(async () => ({ status: 'ok' as const, waiting: 2, active: 1, delayed: 0, failed: 4, deadLetter: 4, oldestWaitingSeconds: 12 })),
    retry: jest.fn(async () => true),
    discard: jest.fn(async () => true),
  };
  const outbox = {
    listDead: jest.fn(async () => [{ id: 'event-1', topic: 'checklists.session-change-notify', attempts: 10, deadAt: null, correlationId: null }]),
    getMetrics: jest.fn(async () => ({ unpublishedCount: 3, deadCount: 1, oldestUnpublishedAt: null, lagMilliseconds: 4_400 })),
    retryDead: jest.fn(async () => true),
    discardDead: jest.fn(async () => false),
  };
  const auditLog = { record: jest.fn(async () => {}) };
  const service = new JobMonitorService(
    jobs as unknown as BackgroundJobsService, outbox as unknown as OutboxService, auditLog as unknown as AuditLogService,
  );
  return { service, jobs, outbox, auditLog };
}

describe('JobMonitorService (stage 28.20)', () => {
  it('shows own and system failures with the queue lag, and never job data', async () => {
    const overview = await harness().service.overview('org-1');
    expect(overview.items.map((item) => item.id)).toEqual(['own', 'own-actor', 'sweep', 'event-1']);
    expect(overview.queue).toEqual({ status: 'ok', waiting: 2, active: 1, delayed: 0, oldestWaitingSeconds: 12 });
    expect(overview.outbox).toEqual({ pending: 3, oldestSeconds: 4 });
    expect(JSON.stringify(overview)).not.toContain('private text');
  });

  it('opens while the queue is down', async () => {
    const { service, jobs } = harness();
    jobs.getOperationalStatus.mockRejectedValueOnce(new Error('down'));
    jobs.listFailed.mockRejectedValueOnce(new Error('down'));
    const overview = await service.overview('org-1');
    expect(overview.queue.status).toBe('unavailable');
    expect(overview.items).toHaveLength(1);
  });

  it('runs a failed job again and writes it to the journal', async () => {
    const { service, jobs, auditLog } = harness();
    await expect(service.retry('queue', 'own', operator)).resolves.toEqual({ accepted: true });
    expect(jobs.retry).toHaveBeenCalledWith('own');
    expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({
      organizationId: 'org-1', actorId: 'admin-1', action: 'background_job.retried',
      metadata: { source: 'queue', jobId: 'own', name: 'assessment.export' },
    }));
  });

  it('refuses a job of another organization and writes nothing', async () => {
    const { service, jobs, auditLog } = harness();
    await expect(service.retry('queue', 'foreign', operator)).rejects.toThrow('Failed job not found');
    await expect(service.discard('queue', 'foreign', operator)).rejects.toThrow('Failed job not found');
    await expect(service.discard('outbox', 'event-9', operator)).rejects.toThrow('Event not found');
    expect(jobs.retry).not.toHaveBeenCalled();
    expect(jobs.discard).not.toHaveBeenCalled();
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it('says so when the job has left the failed list meanwhile', async () => {
    const { service, jobs } = harness();
    jobs.discard.mockResolvedValueOnce(false);
    await expect(service.discard('queue', 'own', operator)).rejects.toThrow('no longer failed');
  });
});
