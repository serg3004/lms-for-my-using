/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { MaterialProjectsService, type ProjectActor } from '../modules/material-projects/material-projects.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('projects of «Учебные материалы» (PostgreSQL, stage 27.14)', () => {
  let prisma: PrismaService;
  let projects: MaterialProjectsService;
  let organizationId: string;
  let foreignId: string;
  let owner: ProjectActor;
  let editor: ProjectActor;
  let reader: ProjectActor;
  let stranger: ProjectActor;
  let foreign: ProjectActor;
  let courseId: string;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService();
    await prisma.$connect();
    projects = new MaterialProjectsService(prisma);
    organizationId = (await prisma.organization.create({ data: { name: 'Material projects', slug: randomUUID() } })).id;
    foreignId = (await prisma.organization.create({ data: { name: 'Foreign material projects', slug: randomUUID() } })).id;
    const user = async (orgId: string, roles: string[]): Promise<ProjectActor> => ({
      id: (await prisma.user.create({ data: { organizationId: orgId, email: `${randomUUID()}@example.test`, firstName: 'Test', lastName: roles[0] ?? 'user', passwordHash: 'unused' } })).id,
      organizationId: orgId, roles,
    });
    owner = await user(organizationId, ['instructor']);
    editor = await user(organizationId, ['instructor']);
    reader = await user(organizationId, ['instructor']);
    stranger = await user(organizationId, ['instructor']);
    foreign = await user(foreignId, ['admin']);
    courseId = (await prisma.course.create({ data: { organizationId, title: 'Fire basics', slug: randomUUID() } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      const where = { organizationId: { in: [organizationId, foreignId].filter(Boolean) } };
      const found = await prisma.materialProject.findMany({ where, select: { id: true } });
      const ids = found.map((row) => row.id);
      await prisma.materialProjectFavorite.deleteMany({ where: { item: { projectId: { in: ids } } } });
      await prisma.materialProjectItem.updateMany({ where: { projectId: { in: ids } }, data: { parentId: null } });
      await prisma.materialProjectItem.deleteMany({ where: { projectId: { in: ids } } });
      await prisma.materialProjectMember.deleteMany({ where: { projectId: { in: ids } } });
      await prisma.materialProject.deleteMany({ where });
      await prisma.auditLog.deleteMany({ where });
      await prisma.course.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.deleteMany({ where: { id: where.organizationId } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('makes an empty project, and keeps roles and organization access in order', async () => {
    const made = await projects.create(owner, { name: 'Onboarding' });
    await expect(projects.items(owner, made.id, {})).resolves.toMatchObject({ items: [], path: [] });
    await projects.addMember(owner, made.id, { userId: editor.id, role: 'editor' });
    await projects.addMember(owner, made.id, { userId: reader.id, role: 'viewer' });
    await expect(projects.addMember(owner, made.id, { userId: reader.id, role: 'viewer' })).rejects.toMatchObject({ status: 400 });
    await expect(projects.addMember(owner, made.id, { userId: foreign.id, role: 'viewer' })).rejects.toMatchObject({ status: 400 });
    // A reader cannot create, an editor can, only the owner manages people.
    await expect(projects.createItem(reader, made.id, { kind: 'link', title: 'Site', url: 'https://example.test' })).rejects.toMatchObject({ status: 403 });
    await expect(projects.createItem(editor, made.id, { kind: 'link', title: 'Site', url: 'https://example.test' })).resolves.toMatchObject({ kind: 'link' });
    await expect(projects.addMember(editor, made.id, { userId: stranger.id, role: 'viewer' })).rejects.toMatchObject({ status: 403 });
    await expect(projects.update(editor, made.id, { name: 'Other' })).rejects.toMatchObject({ status: 403 });
    await expect(projects.setMemberRole(owner, made.id, owner.id, 'viewer')).rejects.toMatchObject({ status: 400 });
    // The stranger sees nothing until the organization is opened for reading.
    await expect(projects.get(stranger, made.id)).rejects.toMatchObject({ status: 404 });
    await projects.update(owner, made.id, { orgAccess: 'view' });
    await expect(projects.get(stranger, made.id)).resolves.toMatchObject({ role: 'viewer' });
    await expect(projects.createItem(stranger, made.id, { kind: 'folder', title: 'X' })).rejects.toMatchObject({ status: 403 });
    await projects.update(owner, made.id, { orgAccess: 'none' });
    await expect(projects.list(stranger)).resolves.not.toEqual(expect.arrayContaining([expect.objectContaining({ id: made.id })]));
    // Another organization never sees it.
    await expect(projects.get(foreign, made.id)).rejects.toMatchObject({ status: 404 });
  });

  it('holds folders, links to library objects, favourites, the trash and restore', async () => {
    const made = await projects.create(owner, { name: 'Safety' });
    await projects.addMember(owner, made.id, { userId: reader.id, role: 'viewer' });
    const folder = await projects.createItem(owner, made.id, { kind: 'folder', title: 'Fire' });
    const inner = await projects.createItem(owner, made.id, { kind: 'folder', title: 'Drills', parentId: folder.id });
    const course = await projects.createItem(owner, made.id, { kind: 'course', title: 'Old name', parentId: inner.id, refType: 'course', refId: courseId });
    expect(course.title).toBe('Fire basics');
    await expect(projects.createItem(owner, made.id, { kind: 'course', title: 'Bad', refType: 'course', refId: randomUUID() })).rejects.toMatchObject({ status: 400 });
    await expect(projects.updateItem(owner, made.id, folder.id, { parentId: inner.id })).rejects.toMatchObject({ status: 400 });

    // A renamed course is renamed in the project, a deleted one is marked as missing.
    await prisma.course.update({ where: { id: courseId }, data: { title: 'Fire basics 2' } });
    const level = await projects.items(owner, made.id, { parentId: inner.id });
    expect(level.items[0]?.title).toBe('Fire basics 2');
    expect(level.path.map((step) => step.title)).toEqual(['Fire', 'Drills']);
    await expect(projects.items(owner, made.id, { search: 'basics' })).resolves.toMatchObject({ items: [expect.objectContaining({ id: course.id })] });

    await projects.setFavorite(owner, made.id, course.id, true);
    await expect(projects.favorites(owner)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ id: course.id, favorite: true })]));
    await expect(projects.recent(owner)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ id: course.id })]));
    await expect(projects.favorites(stranger)).resolves.toEqual([]);

    // Deleting the folder takes everything inside; only the top shows in the trash and all comes back.
    await projects.deleteItem(owner, made.id, folder.id);
    await expect(projects.items(owner, made.id, {})).resolves.toMatchObject({ items: [] });
    const trash = await projects.trash(owner);
    const mine = trash.filter((row) => row.projectId === made.id);
    expect(mine.map((row) => row.id)).toEqual([folder.id]);
    await expect(projects.trash(reader)).resolves.toEqual([]);
    await expect(projects.restoreItem(reader, made.id, folder.id)).rejects.toMatchObject({ status: 403 });
    await projects.restoreItem(owner, made.id, folder.id);
    await expect(projects.items(owner, made.id, { parentId: inner.id })).resolves.toMatchObject({ items: [expect.objectContaining({ id: course.id })] });
    await expect(projects.trash(owner).then((rows) => rows.filter((row) => row.projectId === made.id))).resolves.toEqual([]);
  });

  it('deletes a project softly and only for the owner', async () => {
    const made = await projects.create(owner, { name: 'Temp' });
    await projects.addMember(owner, made.id, { userId: editor.id, role: 'editor' });
    await expect(projects.remove(editor, made.id)).rejects.toMatchObject({ status: 403 });
    await projects.remove(owner, made.id);
    await expect(projects.get(owner, made.id)).rejects.toMatchObject({ status: 404 });
  });
});
