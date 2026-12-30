import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';

import { OpenMaterialsService } from './open-materials.service.js';

const learner = { id: 'user-1', organizationId: 'org-1', roles: ['learner'] };
const course = (id: string, status = 'published') => ({ id, status, deletedAt: null });
const file = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, description: null, kind: 'file', fileName: `${id}.pdf`, fileUrl: null, sizeBytes: 10, status: 'active',
  objectKey: `key/${id}`, scanStatus: 'available', folderId: null, course: null, links: [], ...extra,
});
const folder = (id: string, extra: Record<string, unknown> = {}) => ({ id, parentId: null, createdBy: 'admin', visibleToStaff: false, accessRoles: [], sharedUserIds: [], ...extra });

function serviceWith(rows: unknown[], folders: unknown[] = []) {
  const findMany = jest.fn<() => Promise<unknown[]>>().mockResolvedValue(rows);
  const prisma = { courseMaterial: { findMany }, libraryFolder: { findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue(folders) } };
  return { service: new OpenMaterialsService(prisma as never), findMany };
}
const ids = async (service: OpenMaterialsService, hidden: string[] = []) => (await service.list(learner, hidden)).map((material) => material.id);

describe('OpenMaterialsService', () => {
  it('shows a library file outside folders and courses, and asks only for files that are not archived', async () => {
    const { service, findMany } = serviceWith([file('free')]);
    await expect(ids(service)).resolves.toEqual(['free']);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1', longreadDocumentId: null, deletedAt: null, status: { not: 'archived' } } }));
  });

  it('hides the files of a folder closed to the person and shows the ones opened to them', async () => {
    const folders = [folder('closed'), folder('all', { visibleToStaff: true }), folder('byRole', { accessRoles: ['learner'] }), folder('byName', { sharedUserIds: ['user-1'] })];
    const { service } = serviceWith(folders.map((entry) => file(`in-${entry.id}`, { folderId: entry.id })), folders);
    await expect(ids(service)).resolves.toEqual(['in-all', 'in-byRole', 'in-byName']);
  });

  it('hides a file that lives only in closed or unpublished courses', async () => {
    const { service } = serviceWith([
      file('narrowed', { course: course('c-hidden') }),
      file('draft', { course: course('c-draft', 'draft') }),
      file('linked', { course: course('c-hidden'), links: [{ course: course('c-open') }] }),
    ]);
    await expect(ids(service, ['c-hidden'])).resolves.toEqual(['linked']);
  });

  it('marks a file that cannot be opened yet, leaves out a rejected one and never gives the storage key', async () => {
    const { service } = serviceWith([file('waiting', { scanStatus: 'pending' }), file('empty', { objectKey: null }), file('bad', { scanStatus: 'rejected' }), file('page', { kind: 'link', fileUrl: 'https://example.com', objectKey: null, scanStatus: null })]);
    const list = await service.list(learner, []);
    expect(list.map((material) => [material.id, material.ready])).toEqual([['waiting', false], ['empty', false], ['page', true]]);
    expect(list[0]).not.toHaveProperty('objectKey');
    await expect(service.find('waiting', learner, [])).rejects.toBeInstanceOf(NotFoundException);
  });

  it('gives no address for a material that is not in the list', async () => {
    const { service } = serviceWith([file('closed', { folderId: 'f' })], [folder('f')]);
    await expect(service.find('closed', learner, [])).rejects.toBeInstanceOf(NotFoundException);
  });
});
