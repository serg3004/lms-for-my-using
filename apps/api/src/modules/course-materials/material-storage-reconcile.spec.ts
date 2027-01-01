import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import type { UploadService } from '../upload/public.js';
import { MaterialStorageLifecycleService } from './material-storage-lifecycle.service.js';

const now = new Date('2027-03-01T00:00:00Z');
const old = new Date('2027-01-01T00:00:00Z');
const key = (name: string) => `organizations/org-1/materials/${name}`;

function harness() {
  const findMany = jest.fn(async () => [
    { id: 'kept', title: 'Kept', objectKey: key('kept'), quarantineKey: null, deletedAt: null },
    { id: 'lost', title: 'Lost', objectKey: key('lost'), quarantineKey: null, deletedAt: null },
    { id: 'deleted', title: 'Deleted', objectKey: key('gone'), quarantineKey: null, deletedAt: old },
  ]);
  const listObjects = jest.fn(async (prefix: string) => prefix.startsWith('quarantine/') ? [] : [
    { key: key('kept'), lastModified: old }, { key: key('orphan'), lastModified: old }, { key: key('uploading'), lastModified: now },
  ]);
  const deleteObject = jest.fn(async (name: string) => { void name; });
  const service = new MaterialStorageLifecycleService(
    { courseMaterial: { findMany } } as unknown as PrismaService,
    { listObjects, deleteObject } as unknown as UploadService,
  );
  return { service, findMany, listObjects, deleteObject };
}

describe('storage reconciliation (stage 28.20)', () => {
  it('reports old orphans and missing files of one organization without deleting anything', async () => {
    const { service, findMany, listObjects, deleteObject } = harness();

    await expect(service.reconcile('org-1', { now })).resolves.toEqual({
      retentionDays: 30, checked: 3, orphans: 1, deleted: 0, missing: [{ id: 'lost', title: 'Lost' }], missingCount: 1,
    });

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-1' }) }));
    expect(listObjects.mock.calls).toEqual([['organizations/org-1/materials/'], ['quarantine/organizations/org-1/materials/']]);
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('deletes only the orphans, and counts only what the storage let go', async () => {
    const { service, deleteObject } = harness();
    await expect(service.reconcile('org-1', { apply: true, now })).resolves.toMatchObject({ orphans: 1, deleted: 1 });
    expect(deleteObject.mock.calls).toEqual([[key('orphan')]]);

    const failing = harness();
    failing.deleteObject.mockRejectedValueOnce(new Error('storage down'));
    await expect(failing.service.reconcile('org-1', { apply: true, now })).resolves.toMatchObject({ deleted: 0 });
  });
});
