/// <reference types="jest" />

import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

import type { PrismaService } from '../database/prisma.service.js';
import { captureRows } from '../modules/undo/undo-rows.js';
import { undoRules, type UndoRule } from '../modules/undo/undo-rules.js';
import { UndoService, UNDO_WINDOW_MS } from '../modules/undo/undo.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

const PASSWORD = 'Undo1!Passwords';

describe('«Отменить» after a deletion — real HTTP stack and PostgreSQL', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let undo: UndoService;
  let erase: jest.Mock<(key: string) => Promise<void>>;
  let org: string;
  let admin: Record<string, string>;
  let other: Record<string, string>;
  let adminId: string;

  const call = (method: string, path: string, headers: Record<string, string>, body?: unknown) => fetch(`${baseUrl}/api/v1${path}`, {
    method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  /** Deletes through the API and returns the id the answer offers to undo with. */
  async function remove(path: string) {
    const response = await call('DELETE', path, admin);
    expect([path, response.status < 300, await response.clone().text()]).toEqual([path, true, expect.any(String)]);
    const id = response.headers.get('x-undo-id');
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    return id!;
  }
  const back = async (id: string, headers = admin) => (await call('POST', `/undo/${id}`, headers)).status;
  const course = (title = 'Курс') => prisma.course.create({ data: { organizationId: org, title, slug: `c-${randomUUID()}` } });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../app.module.js');
    const { PrismaService: Prisma } = await import('../database/prisma.service.js');
    const { UploadService } = await import('../modules/upload/public.js');
    const { ApiExceptionFilter } = await import('../common/filters/api-exception.filter.js');
    const { hashPassword } = await import('../modules/auth/passwords.js');
    erase = jest.fn<(key: string) => Promise<void>>().mockResolvedValue(undefined);
    jest.spyOn(UploadService.prototype, 'deleteObject').mockImplementation(erase);
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const express = testingModule.createNestApplication<NestExpressApplication>({ bodyParser: false });
    express.useBodyParser('json');
    app = express;
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(Prisma);
    undo = app.get(UndoService, { strict: false });
    const runId = randomUUID();
    org = (await prisma.organization.create({ data: { name: `Undo ${runId}`, slug: `undo-${runId}` } })).id;
    const person = async (label: string) => {
      const email = `${label}-${runId}@example.test`;
      const user = await prisma.user.create({ data: { organizationId: org, email, passwordHash: await hashPassword(PASSWORD), firstName: label, lastName: 'Тест' } });
      await prisma.membership.create({ data: { organizationId: org, userId: user.id, role: 'admin' } });
      const response = await call('POST', '/auth/login', {}, { organizationId: org, email, password: PASSWORD });
      const body = (await response.json()) as { data?: { accessToken: string }; accessToken?: string };
      return { id: user.id, headers: { authorization: `Bearer ${body.accessToken ?? body.data!.accessToken}` } };
    };
    const first = await person('admin');
    adminId = first.id;
    admin = first.headers;
    other = (await person('second')).headers;
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    try {
      if (org) {
        const where = { organizationId: org };
        await prisma.auditLog.deleteMany({ where });
        await prisma.checklistItem.deleteMany({ where });
        await prisma.checklistItemGroup.deleteMany({ where });
        await prisma.checklist.deleteMany({ where });
        await prisma.competency.deleteMany({ where });
        await prisma.courseMaterialLink.deleteMany({ where });
        await prisma.courseMaterial.deleteMany({ where });
        await prisma.course.deleteMany({ where });
        await prisma.libraryFolder.deleteMany({ where });
        await prisma.user.deleteMany({ where });
        await prisma.organization.delete({ where: { id: org } });
      }
    } finally {
      await app?.close();
    }
  });

  it('asks the database a valid question for every kind of deletion', async () => {
    const id = randomUUID();
    const context = { prisma, organizationId: org, userId: adminId, params: { id, userId: id, instructorId: id, courseId: id, materialId: id, placementId: id, templateId: id, managerId: id, key: 'x' } };
    for (const [name, rule] of Object.entries(undoRules as Record<string, UndoRule>)) {
      await expect(captureRows(prisma, await rule.rows(context), rule.hard).catch((error: unknown) => { throw new Error(`${name}: ${String(error)}`); })).resolves.toBeDefined();
      for (const query of (await rule.added?.(context)) ?? []) await expect(captureRows(prisma, [query])).resolves.toEqual([]);
    }
  });

  it('brings a deleted course back with its address, once, and only for the person who deleted it', async () => {
    const row = await course('Охрана труда');
    const id = await remove(`/courses/${row.id}`);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: row.id } })).deletedAt).not.toBeNull();
    expect(await back(id, other)).toBe(404);
    expect(await back(id)).toBe(200);
    expect(await prisma.course.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ deletedAt: null, slug: row.slug });
    expect(await back(id)).toBe(404);
  });

  it('says so when the address has been taken meanwhile', async () => {
    const row = await course();
    const id = await remove(`/courses/${row.id}`);
    await prisma.course.create({ data: { organizationId: org, title: 'Новый', slug: row.slug } });
    expect(await back(id)).toBe(409);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: row.id } })).deletedAt).not.toBeNull();
  });

  it('remakes a row the database really removed, with what hung on it', async () => {
    const linked = await course();
    const competency = await prisma.competency.create({ data: { organizationId: org, name: 'Работа на высоте' } });
    await prisma.competencyCourse.create({ data: { organizationId: org, competencyId: competency.id, courseId: linked.id } });
    const id = await remove(`/competencies/${competency.id}`);
    expect(await prisma.competencyCourse.count({ where: { competencyId: competency.id } })).toBe(0);
    expect(await back(id)).toBe(200);
    expect(await prisma.competency.findUniqueOrThrow({ where: { id: competency.id }, include: { courses: true } })).toMatchObject({ name: 'Работа на высоте', courses: [{ courseId: linked.id }] });
  });

  it('returns a group of criteria together with its criteria', async () => {
    const checklist = await prisma.checklist.create({ data: { organizationId: org, title: 'Обход' } });
    const group = await prisma.checklistItemGroup.create({ data: { organizationId: org, checklistId: checklist.id, title: 'Выходы' } });
    const item = await prisma.checklistItem.create({ data: { organizationId: org, checklistId: checklist.id, groupId: group.id, text: 'Двери свободны' } });
    const id = await remove(`/checklist-item-groups/${group.id}?items=delete`);
    expect(await prisma.checklistItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ groupId: null, deletedAt: expect.any(Date) });
    expect(await back(id)).toBe(200);
    expect(await prisma.checklistItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ groupId: group.id, deletedAt: null });
  });

  it('puts a course back into its removed folder', async () => {
    const folder = await prisma.libraryFolder.create({ data: { organizationId: org, scope: 'course', name: 'Безопасность' } });
    const filed = await prisma.course.create({ data: { organizationId: org, title: 'Курс в папке', slug: `c-${randomUUID()}`, folderId: folder.id } });
    const id = await remove(`/library-folders/${folder.id}`);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: filed.id } })).folderId).toBeNull();
    expect(await back(id)).toBe(200);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: filed.id } })).folderId).toBe(folder.id);
  });

  it('keeps the files of a deleted material until the deletion can no longer be taken back', async () => {
    const linked = await course();
    const material = () => prisma.courseMaterial.create({ data: { organizationId: org, title: 'Инструкция', slug: `m-${randomUUID()}`, objectKey: `org/${org}/${randomUUID()}.pdf` } });
    const kept = await material();
    await prisma.courseMaterialLink.create({ data: { organizationId: org, materialId: kept.id, courseId: linked.id } });
    const id = await remove(`/materials/${kept.id}`);
    expect(erase).not.toHaveBeenCalled();
    expect(await back(id)).toBe(200);
    expect(await prisma.courseMaterialLink.count({ where: { materialId: kept.id } })).toBe(1);

    const dropped = await material();
    const late = await remove(`/materials/${dropped.id}`);
    expect(await undo.purgeExpired(new Date(Date.now() + UNDO_WINDOW_MS + 1_000))).toBeGreaterThanOrEqual(1);
    expect(erase).toHaveBeenCalledWith(dropped.objectKey);
    expect(erase).not.toHaveBeenCalledWith(kept.objectKey);
    expect(await back(late)).toBe(404);
  });
});
