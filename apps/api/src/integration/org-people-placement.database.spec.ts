/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 28.9: a person who appears or changes place gets the catalog position, its courses, the courses of the
// automatic rules and the dynamic groups; a department gives its language and address; the hire date is counted.
const PASSWORD = 'OrgPlacement12345!';

describe('placement of people — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;
  let departmentId: string;
  let adminHeaders: Record<string, string>;
  const cashier = { id: '', course: '' };
  const seller = { id: '', course: '' };
  let ruleCourse = '';

  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, { method, headers: adminHeaders, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as { data?: unknown }) : {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: ((parsed as { data?: unknown }).data ?? parsed) as any };
  };

  const course = async (title: string) => (await prisma.course.create({ data: { organizationId, title, slug: `${title.toLowerCase()}-${randomUUID().slice(0, 8)}`, status: 'published' } })).id;

  async function position(target: { id: string; course: string }, title: string) {
    target.id = (await prisma.position.create({ data: { organizationId, code: title.slice(0, 3).toUpperCase(), title } })).id;
    target.course = await course(`${title}-course`);
    expect((await call('PUT', `/org-structure/positions/${target.id}/courses`, { courseIds: [target.course] })).status).toBe(200);
  }

  const assigned = async (userId: string) =>
    (await prisma.assignment.findMany({ where: { organizationId, userId, deletedAt: null, status: { not: 'cancelled' } }, select: { courseId: true } })).map((row) => row.courseId).sort();
  const place = (userId: string) => prisma.departmentMembership.findFirst({ where: { organizationId, userId, isPrimary: true, effectiveTo: null } });
  const newPerson = (label: string, extra: Record<string, unknown> = {}) => ({ organizationId, email: `${label}-${randomUUID()}@example.test`, password: PASSWORD, firstName: label, lastName: 'Person', ...extra });
  // The window of an employee saves all of its fields at once.
  const saveWindow = (userId: string, input: { email: string; firstName: string; lastName: string }, extra: Record<string, unknown>) =>
    call('PATCH', `/users/${userId}`, { email: input.email.toLowerCase(), firstName: input.firstName, lastName: input.lastName, status: 'active', locale: 'kk', timezone: 'Asia/Almaty', ...extra });
  const inGroup = async (groupId: string, userId: string) => (await prisma.groupMember.count({ where: { organizationId, groupId, userId, deletedAt: null } })) === 1;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../app.module.js');
    const { PrismaService: Prisma } = await import('../database/prisma.service.js');
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(Prisma);
    const runId = randomUUID();
    organizationId = (await prisma.organization.create({ data: { name: `Placement ${runId}`, slug: `placement-${runId}` } })).id;
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `admin-${runId}@example.test`;
    const admin = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: 'Admin', lastName: 'Person' } });
    await prisma.membership.create({ data: { organizationId, userId: admin.id, role: 'admin' } });
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email, password: PASSWORD }) });
    const signed = (await response.json()) as { accessToken?: string; data?: { accessToken: string } };
    adminHeaders = { authorization: `Bearer ${signed.accessToken ?? signed.data?.accessToken}`, 'content-type': 'application/json' };

    departmentId = (await prisma.department.create({ data: { organizationId, name: 'Shop', language: 'kk', address: 'Abay 1' } })).id;
    await position(cashier, 'Cashier');
    await position(seller, 'Seller');
    ruleCourse = await course('Welcome');
    const rule = await call('POST', '/assignment-rules', { name: 'Newcomers of the shop', trigger: 'join', departmentId, courseIds: [ruleCourse] });
    expect(rule.status).toBe(201);
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.assignmentRuleRun.deleteMany({ where: { organizationId } });
        await prisma.assignmentRule.deleteMany({ where: { organizationId } });
        await prisma.positionCourse.deleteMany({ where: { organizationId } });
        await prisma.assignment.deleteMany({ where: { organizationId } });
        await prisma.group.deleteMany({ where: { organizationId } });
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.orgStructureEvent.deleteMany({ where: { organizationId } });
        await prisma.session.deleteMany({ where: { organizationId } });
        await prisma.user.deleteMany({ where: { organizationId } });
        await prisma.organization.deleteMany({ where: { id: organizationId } });
      }
    } finally {
      await app?.close();
    }
  });

  it('links a typed position, assigns its courses and the rule courses, and takes the language of the department', async () => {
    const person = newPerson('typed', { position: '  cashier ', departmentId, role: 'learner' });
    const created = await call('POST', '/users', person);
    expect(created.status).toBe(201);
    expect((await place(created.body.id))!.positionId).toBe(cashier.id);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: created.body.id } })).toMatchObject({ position: 'Cashier', locale: 'kk' });
    expect(await assigned(created.body.id)).toEqual([cashier.course, ruleCourse].sort());

    expect((await saveWindow(created.body.id, person, { positionId: seller.id })).status).toBe(200);
    expect((await place(created.body.id))!.positionId).toBe(seller.id);
    expect(await assigned(created.body.id)).toEqual([seller.course, ruleCourse].sort());

    expect((await saveWindow(created.body.id, person, { positionId: null })).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: created.body.id } })).position).toBeNull();
    expect(await assigned(created.body.id)).toEqual([ruleCourse]);
  });

  it('links the position named in an import and says when the catalog has no such position', async () => {
    const known = newPerson('imported', { position: 'Cashier' });
    const unknown = newPerson('stranger', { position: 'Astronaut' });
    const imported = await call('POST', '/users/import', { organizationId, departmentId, role: 'learner', mode: 'create', users: [known, unknown].map((row) => ({ ...row, organizationId: undefined })) });
    expect(imported.status).toBe(201);
    expect(imported.body.rows.map((row: { note?: string }) => row.note)).toEqual([undefined, 'position_unknown']);
    const first = await prisma.user.findFirstOrThrow({ where: { organizationId, email: known.email.toLowerCase() } });
    expect((await place(first.id))!.positionId).toBe(cashier.id);
    expect(await assigned(first.id)).toEqual([cashier.course, ruleCourse].sort());
  });

  it('counts «hired within» from the hire date and keeps the groups right after a transfer', async () => {
    const other = (await prisma.department.create({ data: { organizationId, name: 'Warehouse' } })).id;
    const definition = { organizationId, key: 'hire_date', type: 'date' as const, labels: { ru: 'Дата приёма', en: 'Hire date', kk: 'Қабылданған күні', zh: '入职日期' } };
    const field = await prisma.userFieldDefinition.upsert({ where: { organizationId_key: { organizationId, key: 'hire_date' } }, create: definition, update: {} });
    const recent = await call('POST', '/groups', { organizationId, name: 'Recent', slug: `recent-${randomUUID().slice(0, 8)}`, isDynamic: true, rule: { departmentId, hiredWithinDays: 30 } });
    expect(recent.status).toBe(201);

    const fresh = await call('POST', '/users', newPerson('fresh', { departmentId, role: 'learner' }));
    expect(await inGroup(recent.body.id, fresh.body.id)).toBe(true);
    const veteran = await call('POST', '/users', newPerson('veteran', { departmentId, role: 'learner', customFields: { [field.key]: '2015-03-01' } }));
    expect(veteran.status).toBe(201);
    expect(await inGroup(recent.body.id, veteran.body.id)).toBe(false);

    expect((await call('POST', '/org-structure/transfers', { userIds: [fresh.body.id], departmentId: other })).body).toEqual({ moved: 1, skipped: 0 });
    expect(await inGroup(recent.body.id, fresh.body.id)).toBe(false);
  });
});
