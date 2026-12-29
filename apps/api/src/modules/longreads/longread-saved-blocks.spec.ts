import { jest } from '@jest/globals';

import { CourseAccessPolicy } from '../course-access/public.js';
import { LongreadSavedBlocksService } from './longread-saved-blocks.service.js';

const FILE = '00000000-0000-4000-8000-000000000001';
const STEP = '00000000-0000-4000-8000-000000000002';
const user = (id: string, roles: string[]) => ({ id, organizationId: 'org', email: `${id}@example.com`, roles }) as never;

function setup(block: unknown, saved?: unknown) {
  const prisma = {
    longreadSavedBlock: { count: jest.fn(async () => 0), create: jest.fn(async (input: { data: { block: unknown; files: { key: string }[] } }) => input), findFirst: jest.fn(async () => saved ?? null), deleteMany: jest.fn(), findMany: jest.fn(async () => []) },
    longreadBlock: { findFirst: jest.fn(async () => block) },
    longreadDocument: { findFirst: jest.fn(async () => ({ id: 'target-doc' })) },
    courseMaterial: { findMany: jest.fn(async () => [{ id: FILE, fileName: 'a.png', mimeType: 'image/png', sizeBytes: 5, objectKey: 'organizations/org/materials/a/1' }]), createMany: jest.fn(async (input: { data: { id: string; objectKey: string }[] }) => input) },
  };
  const storage = { copyObject: jest.fn(async (_from: string, to: string) => to), deleteObject: jest.fn(async () => undefined), createMaterialObjectKey: (org: string, id: string) => `organizations/${org}/materials/${id}/new` };
  const entities = { assertAuthor: jest.fn(async () => undefined) };
  return { prisma, storage, service: new LongreadSavedBlocksService(prisma as never, entities as never, new CourseAccessPolicy(), storage as never) };
}

describe('saved longread blocks', () => {
  it('keeps its own copy of the files of a block', async () => {
    const { service, prisma, storage } = setup({ type: 'image', schemaVersion: 1, title: null, content: { fileId: FILE }, settings: null, chapter: { documentId: 'doc' } });
    await service.save(user('u', ['instructor']), 'longread', { blockId: 'b', name: 'Pump' });
    expect(storage.copyObject).toHaveBeenCalledWith('organizations/org/materials/a/1', expect.stringMatching(/^saved-blocks\/organizations\/org\//));
    expect(prisma.longreadSavedBlock.create.mock.calls[0]![0].data.files).toHaveLength(1);
  });

  it('copies the files into the other longread and gives inner ids again', async () => {
    const content = { steps: [{ id: STEP, fileId: FILE, choices: [{ next: STEP }] }] };
    const { service, prisma } = setup(null, { block: { type: 'scenario', schemaVersion: 1, title: null, content }, files: [{ id: FILE, fileName: 'a.png', mimeType: 'image/png', sizeBytes: 5, key: 'saved-blocks/x' }] });
    const result = await service.use(user('u', ['instructor']), 'longread', 'saved');
    const step = (result.content as typeof content).steps[0]!;
    const material = prisma.courseMaterial.createMany.mock.calls[0]![0].data[0]!;
    expect(step.fileId).toBe(material.id);
    expect(step.id).not.toBe(STEP);
    expect(step.choices[0]!.next).toBe(step.id);
    expect(material.objectKey).toBe(`organizations/org/materials/${material.id}/new`);
  });

  it('refuses a block with a test and deleting the block of another instructor', async () => {
    const { service, prisma } = setup({ type: 'section', schemaVersion: 1, title: null, content: { blocks: [{ type: 'exercise' }] }, settings: null, chapter: { documentId: 'doc' } }, { authorId: 'writer', files: [] });
    await expect(service.save(user('u', ['instructor']), 'longread', { blockId: 'b', name: 'x' })).rejects.toMatchObject({ status: 400 });
    await expect(service.delete(user('other', ['instructor']), 'saved')).rejects.toMatchObject({ status: 403 });
    expect(prisma.longreadSavedBlock.deleteMany).not.toHaveBeenCalled();
  });
});
