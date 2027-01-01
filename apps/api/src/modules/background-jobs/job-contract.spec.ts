import { jest } from '@jest/globals';

import type { BackgroundJobBackend } from './background-job.backend.js';
import { BackgroundJobsService } from './background-jobs.service.js';
import type { BackgroundJob, BackgroundJobHandler, JobContract } from './background-jobs.types.js';
import { failureReason } from './job-errors.js';

const previousWorkerFlag = process.env['BACKGROUND_JOBS_RUN_WORKER'];
beforeAll(() => { process.env['BACKGROUND_JOBS_RUN_WORKER'] = 'true'; });
afterAll(() => {
  if (previousWorkerFlag === undefined) delete process.env['BACKGROUND_JOBS_RUN_WORKER'];
  else process.env['BACKGROUND_JOBS_RUN_WORKER'] = previousWorkerFlag;
});

async function worker(handler: BackgroundJobHandler, contract: JobContract = {}) {
  let processor!: BackgroundJobHandler;
  const enqueue = jest.fn<BackgroundJobBackend['enqueue']>(async () => ({ id: 'id', deduplicated: false }));
  const backend = { start: async (run: BackgroundJobHandler) => { processor = run; }, enqueue, upsertRecurring: async () => {} };
  const service = new BackgroundJobsService(backend as unknown as BackgroundJobBackend);
  service.registerHandler('export.build', handler, contract);
  await service.onApplicationBootstrap();
  const run = async (job: Partial<BackgroundJob>) => processor({ id: '1', name: 'export.build', data: {}, attemptsMade: 0, ...job });
  return { service, enqueue, run };
}

describe('job contract across releases (stage 28.20)', () => {
  it('reads a job queued before payload versions existed as version 1', async () => {
    const handler = jest.fn<BackgroundJobHandler>(async () => {});
    const { run } = await worker(handler, { version: 2 });
    await run({});
    await run({ version: 2 });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('sets aside a newer version, a version no longer read and an unknown job without running anything', async () => {
    const handler = jest.fn<BackgroundJobHandler>(async () => {});
    const { run } = await worker(handler, { version: 3, oldestVersion: 2 });
    await expect(run({ version: 4 })).rejects.toThrow('quarantine:unsupported_version');
    await expect(run({ version: 1 })).rejects.toThrow('quarantine:unsupported_version');
    await expect(run({ name: 'added.later' })).rejects.toThrow('quarantine:unknown_job');
    expect(handler).not.toHaveBeenCalled();
  });

  it('stamps the version this release writes on what it queues', async () => {
    const { service, enqueue } = await worker(async () => {}, { version: 2 });
    await service.enqueue('export.build', {}, { idempotencyKey: 'a' });
    expect(enqueue.mock.calls[0]?.[2]).toMatchObject({ version: 2, idempotencyKey: 'a' });
  });

  it('fails an attempt that runs past its time limit', async () => {
    const { run } = await worker(() => new Promise<void>(() => {}), { timeoutMs: 20 });
    await expect(run({})).rejects.toThrow('job_timeout:20');
  });

  it('tells a person only a fixed reason, never the error text', () => {
    expect(failureReason('quarantine:unknown_job')).toBe('unknown_job');
    expect(failureReason('job_timeout:20')).toBe('timeout');
    expect(failureReason('duplicate key value (email)=(person@example.com)')).toBe('error');
  });
});
