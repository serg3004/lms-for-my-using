import { jest } from '@jest/globals';
import { queueDepth } from '../../common/observability/metrics.js';

import { BullMqBackgroundJobBackend } from './bullmq-background-job.backend.js';
import { DisabledBackgroundJobBackend } from './disabled-background-job.backend.js';

describe('BullMqBackgroundJobBackend operational checks', () => {
  it('reports queue and dead-letter counts and refreshes their metrics', async () => {
    const backend = Object.create(BullMqBackgroundJobBackend.prototype) as BullMqBackgroundJobBackend;
    const queue = {
      getJobCounts: jest.fn().mockResolvedValue({ waiting: 3, active: 2, delayed: 1, failed: 4 }),
      getWaiting: jest.fn().mockResolvedValue([{ timestamp: Date.now() - 30_000 }]),
    };
    const deadLetterQueue = {
      getJobCounts: jest.fn().mockResolvedValue({ waiting: 2, active: 1, delayed: 0, failed: 3, completed: 4 }),
    };
    Object.assign(backend, { queue, deadLetterQueue });

    await expect(backend.getOperationalStatus()).resolves.toEqual({
      status: 'ok',
      waiting: 3,
      active: 2,
      delayed: 1,
      failed: 4,
      deadLetter: 10,
      oldestWaitingSeconds: 30,
    });
    expect(queue.getJobCounts).toHaveBeenCalledWith('waiting', 'active', 'delayed', 'failed');
    expect(deadLetterQueue.getJobCounts).toHaveBeenCalledWith('waiting', 'active', 'delayed', 'failed', 'completed');

    const samples = (await queueDepth.get()).values;
    expect(samples.find(({ labels }) => labels.queue === 'background' && labels.state === 'active')?.value).toBe(2);
    expect(samples.find(({ labels }) => labels.queue === 'dead_letter' && labels.state === 'total')?.value).toBe(10);
  });

  it('treats omitted BullMQ count fields as zero', async () => {
    const backend = Object.create(BullMqBackgroundJobBackend.prototype) as BullMqBackgroundJobBackend;
    Object.assign(backend, {
      queue: { getJobCounts: jest.fn().mockResolvedValue({}), getWaiting: jest.fn().mockResolvedValue([]) },
      deadLetterQueue: { getJobCounts: jest.fn().mockResolvedValue({}) },
    });

    await expect(backend.getOperationalStatus()).resolves.toMatchObject({
      waiting: 0,
      active: 0,
      delayed: 0,
      failed: 0,
      deadLetter: 0,
    });
  });
});

describe('BullMqBackgroundJobBackend failed jobs (stage 28.20)', () => {
  function withJob(state: string) {
    const backend = Object.create(BullMqBackgroundJobBackend.prototype) as BullMqBackgroundJobBackend;
    const job = {
      id: 'job-1', name: 'export.build', attemptsMade: 5, finishedOn: Date.UTC(2027, 0, 1), failedReason: 'quarantine:unsupported_version',
      data: { data: { organizationId: 'org-1' }, idempotencyKey: 'k', telemetryContext: { requestId: 'request-1' } },
      getState: jest.fn(async () => state), retry: jest.fn(async () => {}), remove: jest.fn(async () => {}),
    };
    const queue = { getFailed: jest.fn(async () => [job]), getJob: jest.fn(async () => job) };
    const deadLetterQueue = { remove: jest.fn(async () => 1) };
    Object.assign(backend, { queue, deadLetterQueue });
    return { backend, job, deadLetterQueue };
  }

  it('lists them with a reason word and the request they came from', async () => {
    await expect(withJob('failed').backend.listFailed()).resolves.toEqual([{
      id: 'job-1', name: 'export.build', data: { organizationId: 'org-1' }, attemptsMade: 5,
      failedAt: new Date(Date.UTC(2027, 0, 1)), reason: 'unsupported_version', requestId: 'request-1',
    }]);
  });

  it('runs a failed job again with all its attempts and forgets the dead-letter record', async () => {
    const { backend, job, deadLetterQueue } = withJob('failed');
    await expect(backend.retry('job-1')).resolves.toBe(true);
    expect(job.retry).toHaveBeenCalledWith('failed', { resetAttemptsMade: true });
    expect(deadLetterQueue.remove).toHaveBeenCalledWith('dead-job-1');
  });

  it('discards a failed job, and touches nothing that is not failed', async () => {
    const failed = withJob('failed');
    await expect(failed.backend.discard('job-1')).resolves.toBe(true);
    expect(failed.job.remove).toHaveBeenCalled();

    const waiting = withJob('waiting');
    await expect(waiting.backend.retry('job-1')).resolves.toBe(false);
    await expect(waiting.backend.discard('job-1')).resolves.toBe(false);
    expect(waiting.job.retry).not.toHaveBeenCalled();
    expect(waiting.job.remove).not.toHaveBeenCalled();
  });
});

describe('DisabledBackgroundJobBackend operational checks', () => {
  it('reports a safe disabled status without contacting Redis', async () => {
    const backend = new DisabledBackgroundJobBackend();

    await expect(backend.getOperationalStatus()).resolves.toEqual({
      status: 'disabled',
      waiting: 0,
      active: 0,
      delayed: 0,
      failed: 0,
      deadLetter: 0,
    });
  });
});
