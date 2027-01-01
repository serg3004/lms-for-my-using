import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import type { BackgroundJobHandler, BackgroundJobsService } from '../background-jobs/public.js';
import { RetriedUploadService } from './retried-upload.service.js';
import { UploadService } from './upload.service.js';

const KEY = 'quarantine/organizations/org-1/materials/m-1/file';

function harness(referenced = 0) {
  const create = jest.fn<(query: unknown) => Promise<void>>().mockResolvedValue();
  const count = jest.fn(async () => referenced);
  let handler!: BackgroundJobHandler;
  const registerHandler = jest.fn((name: string, run: BackgroundJobHandler) => { void name; handler = run; });
  const service = new RetriedUploadService(
    { outboxEvent: { create }, courseMaterial: { count } } as unknown as PrismaService,
    { registerHandler } as unknown as BackgroundJobsService,
  );
  service.onModuleInit();
  const run = (data: Record<string, unknown>) => handler({ id: '1', name: 'storage.delete-object', data, attemptsMade: 0 });
  return { service, create, run };
}

describe('deletion of stored files that does not get lost (stage 28.20)', () => {
  const remove = jest.spyOn(UploadService.prototype, 'deleteObject');
  beforeEach(() => { remove.mockReset(); remove.mockResolvedValue(); });
  afterAll(() => { remove.mockRestore(); });

  it('queues nothing when the deletion works', async () => {
    const { service, create } = harness();
    await service.deleteObject(KEY);
    expect(create).not.toHaveBeenCalled();
  });

  it('hands a failed deletion to the queue for its organization and still reports the failure', async () => {
    const { service, create } = harness();
    remove.mockRejectedValueOnce(new Error('storage down'));
    await expect(service.deleteObject(KEY)).rejects.toThrow('storage down');
    expect(create).toHaveBeenCalledWith({ data: { topic: 'storage.delete-object', payload: { key: KEY, organizationId: 'org-1' } } });
  });

  it('queues nothing while storage is not configured', async () => {
    const { service, create } = harness();
    remove.mockRejectedValueOnce(new ServiceUnavailableException('File storage is not configured'));
    await expect(service.deleteObject(KEY)).rejects.toThrow('not configured');
    expect(create).not.toHaveBeenCalled();
  });

  it('repeats the deletion, but never of an object a material still names', async () => {
    await harness().run({ key: KEY });
    expect(remove).toHaveBeenCalledWith(KEY);
    remove.mockClear();
    await harness(1).run({ key: KEY });
    expect(remove).not.toHaveBeenCalled();
  });

  it('sets a damaged job aside', async () => {
    await expect(harness().run({})).rejects.toThrow('quarantine:malformed_payload');
  });
});
