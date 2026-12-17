/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 27.8: dynamic groups, structure snapshots and competencies, through the real HTTP stack and Postgres.
const PASSWORD = 'OrgInsights12345!';

describe('organization structure extras — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;
  let adminHeaders: Record<string, string>;
  const emails = new Map<string, string>();

  async function createUser(label: string, role: 'admin' | 'learner') {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${label}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: label, lastName: 'Person' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    emails.set(user.id, email);
    return user.id;
  }

  async function login(userId: string) {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email: emails.get(userId), password: PASSWORD }) });
    const body = (await response.json()) as { accessToken?: string; data?: { accessToken: string } };
    return { authorization: `Bearer ${body.accessToken ?? body.data?.accessToken}`, 'content-type': 'application/json' };
  }

  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, { method, headers: adminHeaders, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as { data?: unknown }) : {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: ((parsed as { data?: unknown }).data ?? parsed) as any };
  };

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
    organizationId = (await prisma.organization.create({ data: { name: `Org insights ${runId}`, slug: `org-insights-${runId}` } })).id;
    adminHeaders = await login(await createUser('admin', 'admin'));
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.assignment.deleteMany({ where: { organizationId } });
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

  async function place(userId: string, departmentId: string, positionId?: string) {
    await prisma.departmentMembership.updateMany({ where: { userId, organizationId, effectiveTo: null }, data: { effectiveTo: new Date() } });
    await prisma.departmentMembership.create({ data: { organizationId, userId, departmentId, positionId: positionId ?? null, isPrimary: true } });
  }

  it('collects a dynamic group by its rule, keeps it in step, and refuses manual members', async () => {
    const root = await prisma.department.create({ data: { organizationId, name: 'Retail' } });
    const child = await prisma.department.create({ data: { organizationId, name: 'Retail Almaty', parentId: root.id } });
    const other = await prisma.department.create({ data: { organizationId, name: 'Warehouse' } });
    const a = await createUser('a', 'learner');
    const b = await createUser('b', 'learner');
    const c = await createUser('c', 'learner');
    await place(a, root.id);
    await place(b, child.id);
    await place(c, other.id);

    const preview = await call('POST', '/groups/rule-preview', { rule: { departmentId: root.id, role: 'learner' } });
    expect(preview.body.count).toBe(2);

    const created = await call('POST', '/groups', { organizationId, name: 'Retail people', slug: `retail-${randomUUID().slice(0, 8)}`, isDynamic: true, rule: { departmentId: root.id, role: 'learner' } });
    expect(created.status).toBe(201);
    expect(created.body.isDynamic).toBe(true);
    const groupId = created.body.id as string;
    const members = async () => ((await call('GET', `/groups/${groupId}/members`)).body as Array<{ id?: string; userId?: string }>).length;
    expect(await members()).toBe(2);

    expect((await call('POST', `/groups/${groupId}/members`, { userId: c })).status).toBe(409);
    expect((await call('POST', '/groups', { organizationId, name: 'No rule', slug: `norule-${randomUUID().slice(0, 8)}`, isDynamic: true })).status).toBe(400);

    await place(b, other.id);
    const synced = await call('POST', `/groups/${groupId}/sync`);
    expect(synced.body).toMatchObject({ groups: 1, joined: 0, left: 1 });
    expect(await members()).toBe(1);

    const changed = await call('PATCH', `/groups/${groupId}`, { rule: { departmentId: other.id } });
    expect(changed.status).toBe(200);
    expect(await members()).toBe(2);

    // A transfer through the API moves the person in or out of the group by itself, no button needed.
    const moved = await call('POST', `/users/${a}/department-transfer`, { departmentId: other.id });
    expect(moved.status).toBe(201);
    expect(await members()).toBe(3);
    await call('POST', `/users/${a}/department-transfer`, { departmentId: root.id });
    expect(await members()).toBe(2);

    const manual = await call('POST', '/groups', { organizationId, name: 'Manual', slug: `manual-${randomUUID().slice(0, 8)}` });
    expect(manual.body.isDynamic).toBe(false);
    expect((await call('POST', `/groups/${manual.body.id}/members`, { userId: c })).status).toBe(201);
  });

  it('keeps address, time zone and language of a department', async () => {
    const created = await call('POST', '/departments', { organizationId, name: 'Almaty office', address: 'Abay 1, Almaty', timezone: 'Asia/Almaty', language: 'kk' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ address: 'Abay 1, Almaty', timezone: 'Asia/Almaty', language: 'kk' });
    const cleared = await call('PATCH', `/departments/${created.body.id}`, { address: null, language: 'en' });
    expect(cleared.body).toMatchObject({ address: null, timezone: 'Asia/Almaty', language: 'en' });
    // The test app has no global error filter, so a bad value shows as 400 or 500, never 2xx.
    expect((await call('PATCH', `/departments/${created.body.id}`, { timezone: 'Mars/Base' })).status).toBeGreaterThanOrEqual(400);
  });

  it('saves the department tree and shows what changed since', async () => {
    const dept = await prisma.department.create({ data: { organizationId, name: 'Before' } });
    const gone = await prisma.department.create({ data: { organizationId, name: 'Will go' } });
    const snapshot = await call('POST', '/org-structure/snapshots', { name: 'Before reorganisation' });
    expect(snapshot.status).toBe(201);

    await prisma.department.update({ where: { id: dept.id }, data: { name: 'After' } });
    await prisma.department.update({ where: { id: gone.id }, data: { archivedAt: new Date(), status: 'archived' } });
    const fresh = await prisma.department.create({ data: { organizationId, name: 'New one' } });

    const detail = await call('GET', `/org-structure/snapshots/${snapshot.body.id}`);
    const kinds = (detail.body.changes as Array<{ kind: string; name: string }>).map((change) => `${change.kind}:${change.name}`);
    expect(kinds).toEqual(expect.arrayContaining(['renamed:After', 'removed:Will go', 'added:New one']));
    expect(fresh.id).toBeTruthy();

    expect(((await call('GET', '/org-structure/snapshots')).body as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((await call('DELETE', `/org-structure/snapshots/${snapshot.body.id}`)).status).toBe(200);
    expect((await call('GET', `/org-structure/snapshots/${snapshot.body.id}`)).status).toBe(404);
  });

  it('finds competency gaps by position and assigns the missing courses', async () => {
    const dept = await prisma.department.create({ data: { organizationId, name: 'Shop' } });
    const position = await prisma.position.create({ data: { organizationId, code: `CASH-${randomUUID().slice(0, 6)}`, title: 'Cashier' } });
    const courseA = await prisma.course.create({ data: { organizationId, title: 'Cash A', slug: `cash-a-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const courseB = await prisma.course.create({ data: { organizationId, title: 'Cash B', slug: `cash-b-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const learner = await createUser('cashier', 'learner');
    await place(learner, dept.id, position.id);

    const created = await call('POST', '/competencies', { name: `Cash work ${randomUUID().slice(0, 6)}`, courseIds: [courseA.id, courseB.id] });
    expect(created.status).toBe(201);
    const competencyId = created.body.id as string;
    expect((await call('POST', '/competencies', { name: 'x', courseIds: [randomUUID()] })).status).toBe(404);

    expect((await call('PUT', `/competencies/${competencyId}/positions/${position.id}`, { level: 3 })).status).toBe(200);
    // A level above 3 is refused (the test app has no global filter, so a bad body shows as 500 here and 400 in the real app).
    expect((await call('PUT', `/competencies/${competencyId}/positions/${position.id}`, { level: 4 })).status).toBeGreaterThanOrEqual(400);

    const overview = await call('GET', '/competencies');
    expect(overview.body.requirements).toEqual(expect.arrayContaining([{ positionId: position.id, competencyId, level: 3 }]));

    let gaps = (await call('GET', '/competencies/gaps')).body as Array<{ userId: string; missing: Array<{ required: number; current: number }> }>;
    const mine = gaps.find((gap) => gap.userId === learner);
    expect(mine?.missing[0]).toMatchObject({ required: 3, current: 0 });

    expect((await call('POST', `/competencies/gaps/${learner}/assign`)).body).toEqual({ assigned: 2 });
    expect((await call('POST', `/competencies/gaps/${learner}/assign`)).body).toEqual({ assigned: 0 });

    await prisma.assignment.updateMany({ where: { organizationId, userId: learner, courseId: courseA.id }, data: { status: 'completed' } });
    gaps = (await call('GET', '/competencies/gaps')).body;
    expect(gaps.find((gap) => gap.userId === learner)?.missing[0]).toMatchObject({ current: 2 });

    await prisma.assignment.updateMany({ where: { organizationId, userId: learner, courseId: courseB.id }, data: { status: 'completed' } });
    gaps = (await call('GET', '/competencies/gaps')).body;
    expect(gaps.find((gap) => gap.userId === learner)).toBeUndefined();

    expect((await call('PUT', `/competencies/${competencyId}/positions/${position.id}`, { level: 0 })).status).toBe(200);
    expect((await call('DELETE', `/competencies/${competencyId}`)).status).toBe(200);
  });
});
