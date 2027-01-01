import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import type { BackgroundJobsService } from '../background-jobs/public.js';
import type { UploadService } from '../upload/public.js';
import type { MaterialMalwareScanService } from './material-malware-scan.service.js';
import type { MaterialMultipartUploadService } from './material-multipart-upload.service.js';
import { MaterialUploadUpkeepService } from './material-upload-upkeep.service.js';

const now = new Date('2027-01-01T12:00:00Z');

function harness(expired: { id: string; quarantineKey: string | null }[], retry: { id: string }[] = []) {
  const findMany = jest.fn<(query: unknown) => Promise<unknown[]>>().mockResolvedValueOnce(expired).mockResolvedValueOnce(retry);
  const updateMany = jest.fn<(query: unknown) => Promise<{ count: number }>>().mockResolvedValue({ count: 1 });
  const deleteObject = jest.fn(async (key: string) => { void key; });
  const dispatch = jest.fn(async (id: string) => { void id; });
  const cleanupExpired = jest.fn(async () => ({ count: 2 }));
  const service = new MaterialUploadUpkeepService(
    { courseMaterial: { findMany, updateMany } } as unknown as PrismaService,
    {} as BackgroundJobsService,
    { deleteObject } as unknown as UploadService,
    { dispatch } as unknown as MaterialMalwareScanService,
    { cleanupExpired } as unknown as MaterialMultipartUploadService,
  );
  return { service, updateMany, deleteObject, dispatch, cleanupExpired };
}

describe('upload upkeep (stage 28.20)', () => {
  it('rejects what ran out of time, deletes its object and clears abandoned uploads', async () => {
    const { service, updateMany, deleteObject, cleanupExpired } = harness([{ id: 'checked', quarantineKey: 'quarantine/a' }, { id: 'never-sent', quarantineKey: null }]);

    await expect(service.run(now)).resolves.toEqual({ expired: 2, asked: 0, abandoned: 2 });

    expect(deleteObject.mock.calls).toEqual([['quarantine/a']]);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ scanStatus: 'rejected', scanReason: 'scan_timeout' }) }));
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ scanStatus: 'rejected', scanReason: 'upload_failed' }) }));
    expect(cleanupExpired).toHaveBeenCalledWith(false, now);
  });

  it('leaves the row as it is when the object cannot be deleted, so the next run tries again', async () => {
    const { service, updateMany, deleteObject } = harness([{ id: 'stuck', quarantineKey: 'quarantine/b' }]);
    deleteObject.mockRejectedValueOnce(new Error('storage down'));

    await expect(service.run(now)).resolves.toMatchObject({ expired: 0 });

    expect(updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ scanStatus: 'rejected' }) }));
  });

  it('asks the scanner again for unanswered checks and goes on after a refusal', async () => {
    const { service, dispatch } = harness([], [{ id: 'one' }, { id: 'two' }]);
    dispatch.mockRejectedValueOnce(new Error('scanner down'));

    await expect(service.run(now)).resolves.toMatchObject({ asked: 2 });

    expect(dispatch.mock.calls).toEqual([['one'], ['two']]);
  });
});
