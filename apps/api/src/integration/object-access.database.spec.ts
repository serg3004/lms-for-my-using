/// <reference types="jest" />

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { ObjectAccessService, type AccessActor } from '../modules/object-access/object-access.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('access to an object, notes and history (PostgreSQL, stage 27.15)', () => {
  let prisma: PrismaService;
  let access: ObjectAccessService;
  let organizationId: string;
  let foreignId: string;
  let admin: AccessActor;
  let author: AccessActor;
  let reader: AccessActor;
  let stranger: AccessActor;
  let foreign: AccessActor;
  let courseId: string;
  let departmentId: string;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService();
    await prisma.$connect();
    access = new ObjectAccessService(prisma);
    organizationId = (await prisma.organization.create({ data: { name: 'Object access', slug: randomUUID() } })).id;
    foreignId = (await prisma.organization.create({ data: { name: 'Foreign object access', slug: randomUUID() } })).id;
    const user = async (orgId: string, roles: string[], last: string): Promise<AccessActor> => ({
      id: (await prisma.user.create({ data: { organizationId: orgId, email: `${randomUUID()}@example.test`, firstName: 'Test', lastName: last, passwordHash: 'unused' } })).id,
      organizationId: orgId, roles,
    });
    admin = await user(organizationId, ['admin'], 'Admin');
    author = await user(organizationId, ['instructor'], 'Author');
    reader = await user(organizationId, ['instructor'], 'Reader');
    stranger = await user(organizationId, ['instructor'], 'Stranger');
    foreign = await user(foreignId, ['admin'], 'Foreign');
    courseId = (await prisma.course.create({ data: { organizationId, title: 'Fire basics', slug: randomUUID() } })).id;
    departmentId = (await prisma.department.create({ data: { organizationId, name: 'Shop' } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      const where = { organizationId: { in: [organizationId, foreignId].filter(Boolean) } };
      await prisma.objectComment.deleteMany({ where });
      await prisma.objectCover.deleteMany({ where });
      await prisma.longread.deleteMany({ where });
      await prisma.objectAccess.deleteMany({ where });
      await prisma.auditLog.deleteMany({ where });
      await prisma.orgStructureEvent.deleteMany({ where });
      await prisma.course.deleteMany({ where });
      await prisma.department.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.deleteMany({ where: { id: where.organizationId } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('keeps an object open to everybody until somebody narrows it', async () => {
    expect(await access.levelOf(stranger, 'course', courseId)).toBe('edit');
    expect((await access.get(stranger, 'course', courseId)).mode).toBe('all');
  });

  it('narrows a course to chosen people: a reader opens it, cannot change it, a stranger does not see it', async () => {
    await access.set(admin, 'course', courseId, { mode: 'selected', members: [{ userId: author.id, level: 'edit' }, { userId: reader.id, level: 'view' }] });
    expect(await access.levelOf(author, 'course', courseId)).toBe('edit');
    expect(await access.levelOf(reader, 'course', courseId)).toBe('view');
    expect(await access.levelOf(stranger, 'course', courseId)).toBeNull();
    expect(await access.levelOf(admin, 'course', courseId)).toBe('edit');
    await expect(access.assertOpen(stranger, 'course', courseId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(access.assertEdit(reader, 'course', courseId)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(access.assertEdit(author, 'course', courseId)).resolves.toBeUndefined();
    expect([...await access.hiddenIds(stranger, 'course')]).toEqual([courseId]);
    expect((await access.hiddenIds(reader, 'course')).size).toBe(0);
    expect((await access.hiddenIds(admin, 'course')).size).toBe(0);
  });

  it('does not let an author lock themselves out, and does not let a reader change the access', async () => {
    await expect(access.set(reader, 'course', courseId, { mode: 'all', members: [] })).rejects.toBeInstanceOf(ForbiddenException);
    await access.set(author, 'course', courseId, { mode: 'selected', members: [{ userId: reader.id, level: 'view' }] });
    expect(await access.levelOf(author, 'course', courseId)).toBe('edit');
  });

  it('opens it again for everybody', async () => {
    await access.set(admin, 'course', courseId, { mode: 'all', members: [] });
    expect(await access.levelOf(stranger, 'course', courseId)).toBe('edit');
    expect((await access.get(admin, 'course', courseId)).members).toEqual([]);
  });

  it('refuses people and objects of another organization', async () => {
    await expect(access.get(foreign, 'course', courseId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(access.set(admin, 'course', courseId, { mode: 'selected', members: [{ userId: foreign.id, level: 'view' }] })).rejects.toBeInstanceOf(NotFoundException);
    await expect(access.addComment(foreign, 'course', courseId, 'hello')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps notes: only people who may open the object write them; the author or an administrator deletes them', async () => {
    await access.set(admin, 'course', courseId, { mode: 'selected', members: [{ userId: author.id, level: 'edit' }] });
    await expect(access.addComment(stranger, 'course', courseId, 'let me in')).rejects.toBeInstanceOf(NotFoundException);
    const { id } = await access.addComment(author, 'course', courseId, 'Fix the second lesson');
    const list = await access.listComments(author, 'course', courseId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ body: 'Fix the second lesson', mine: true });
    await expect(access.deleteComment(reader, id)).rejects.toBeInstanceOf(ForbiddenException);
    await access.deleteComment(admin, id);
    expect(await access.listComments(author, 'course', courseId)).toHaveLength(0);
    await access.set(admin, 'course', courseId, { mode: 'all', members: [] });
  });

  it('writes the history of an object, and merges the structure journal for a department', async () => {
    const history = await access.history(admin, 'course', courseId, 1, 50);
    expect(history.items.map((row) => row.action)).toEqual(expect.arrayContaining(['object_access.updated', 'object_comment.created', 'object_comment.deleted']));
    expect(history.items[0]?.actor).toContain('Admin');
    await prisma.orgStructureEvent.create({ data: { organizationId, actorId: admin.id, entityType: 'department', entityId: departmentId, eventType: 'department.updated', operationId: randomUUID() } });
    await access.set(admin, 'department', departmentId, { mode: 'selected', members: [{ userId: author.id, level: 'view' }] });
    const department = await access.history(admin, 'department', departmentId, 1, 50);
    expect(department.items.map((row) => row.action)).toEqual(expect.arrayContaining(['department.updated', 'object_access.updated']));
    expect(department.total).toBe(2);
  });

  it('keeps the cover of a library card: set, listed, changed, cleared and checked against the object access', async () => {
    const longread = await prisma.longread.create({ data: { organizationId, title: 'Cover me', slug: randomUUID(), createdBy: author.id } });
    expect((await access.listCovers(admin, 'longread')).items).toEqual([]);
    await access.setCover(admin, 'longread', longread.id, { color: 'green', icon: 'shield' });
    expect((await access.listCovers(author, 'longread')).items).toEqual([{ id: longread.id, color: 'green', icon: 'shield' }]);
    await access.setCover(admin, 'longread', longread.id, { color: 'blue', icon: null });
    expect((await access.listCovers(admin, 'longread')).items).toEqual([{ id: longread.id, color: 'blue', icon: null }]);
    expect((await access.listCovers(admin, 'assessment')).items).toEqual([]);
    expect((await access.listCovers(foreign, 'longread')).items).toEqual([]);
    await access.set(admin, 'longread', longread.id, { mode: 'selected', members: [{ userId: reader.id, level: 'view' }] });
    await expect(access.setCover(reader, 'longread', longread.id, { color: 'red', icon: null })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(access.setCover(stranger, 'longread', longread.id, { color: 'red', icon: null })).rejects.toBeInstanceOf(NotFoundException);
    await access.setCover(admin, 'longread', longread.id, { color: null, icon: null });
    expect((await access.listCovers(admin, 'longread')).items).toEqual([]);
    await prisma.objectAccess.deleteMany({ where: { organizationId } });
    await prisma.longread.delete({ where: { id: longread.id } });
  });
});
