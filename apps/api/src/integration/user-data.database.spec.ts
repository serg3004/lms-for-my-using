/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { AUTHORSHIP, PERSON_DATA } from '../modules/users/person-data.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Plan 28.17: the data of one person, given out and taken away, through the real HTTP stack and Postgres.
const PASSWORD = 'PersonData1!';

describe('data of one person — database', () => {
  let app: INestApplication;
  let base: string;
  let prisma: PrismaService;
  let organizationId: string;
  let otherOrganizationId: string;

  async function createUser(label: string, role: 'learner' | 'admin', organization = organizationId) {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${label}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({
      data: { organizationId: organization, email, passwordHash: await hashPassword(PASSWORD), firstName: `First${label}`, lastName: `Last${label}`, phone: '+77010000000', memberships: { create: { role, organizationId: organization } } },
    });
    return { id: user.id, email, organizationId: organization };
  }

  async function signIn(user: { email: string; organizationId: string }) {
    const response = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId: user.organizationId, email: user.email, password: PASSWORD }) });
    const body = (await response.json()) as { accessToken: string };
    return { authorization: `Bearer ${body.accessToken}`, 'content-type': 'application/json' };
  }

  const ask = (headers: Record<string, string>, method: string, path: string, body?: unknown) =>
    fetch(`${base}/api/v1${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const [{ Test }, { AppModule }, { PrismaService: Prisma }, { ApiExceptionFilter }] = await Promise.all([
      import('@nestjs/testing'), import('../app.module.js'), import('../database/prisma.service.js'), import('../common/filters/api-exception.filter.js'),
    ]);
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    prisma = app.get(Prisma);
    const run = randomUUID();
    organizationId = (await prisma.organization.create({ data: { name: `Data ${run}`, slug: `data-${run}` } })).id;
    otherOrganizationId = (await prisma.organization.create({ data: { name: `Data other ${run}`, slug: `data-other-${run}` } })).id;
  });

  afterAll(async () => {
    try {
      for (const id of [organizationId, otherOrganizationId]) {
        if (!id) continue;
        await prisma.auditLog.deleteMany({ where: { organizationId: id } });
        await prisma.assignment.deleteMany({ where: { organizationId: id } });
        await prisma.course.deleteMany({ where: { organizationId: id } });
        await prisma.user.deleteMany({ where: { organizationId: id } });
        await prisma.organization.deleteMany({ where: { id } });
      }
    } finally {
      await app?.close();
    }
  });

  it('knows every column that names a person', async () => {
    const found = await prisma.$queryRaw<{ name: string }[]>`
      select distinct table_name || '.' || column_name as name from (
        select c.conrelid::regclass::text as table_name, a.attname::text as column_name from pg_constraint c
          join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
          where c.contype = 'f' and c.confrelid = 'users'::regclass and a.attname <> 'organization_id'
        union
        select table_name::text, column_name::text from information_schema.columns where table_schema = 'public' and data_type = 'uuid'
          and column_name ~ '(^|_)(user|actor|employee|instructor|manager|assignee|observer|reviewer|recipient|author|owner|inspector)_id$|_by$|_by_id$'
      ) t`;
    const known = new Set([
      ...PERSON_DATA.flatMap((entry) => entry.columns.map((column) => `${entry.table}.${column}`)),
      ...Object.entries(AUTHORSHIP).flatMap(([table, columns]) => columns.map((column) => `${table}.${column}`)),
    ]);
    // A new table that names a person must be added to person-data.ts, with what happens to it.
    expect(found.map((row) => row.name).filter((name) => !known.has(name))).toEqual([]);
    expect([...known].filter((name) => !found.some((row) => row.name === name))).toEqual([]);
  });

  it('asks the administrator to confirm, gives the data out and takes the person away once', async () => {
    const admin = await createUser('admin', 'admin');
    const learner = await createUser('learner', 'learner');
    const stranger = await createUser('stranger', 'admin', otherOrganizationId);
    const course = await prisma.course.create({ data: { organizationId, title: 'Kept course', slug: 'kept-course', status: 'published' } });
    await prisma.assignment.create({ data: { organizationId, courseId: course.id, userId: learner.id } });
    await prisma.notification.create({ data: { organizationId, userId: learner.id, type: 'assignment', data: {} } });
    await prisma.auditLog.create({ data: { organizationId, actorId: admin.id, action: 'user.updated', targetType: 'user', targetId: learner.id, summary: `Changed ${learner.email}`, metadata: { email: learner.email } } });
    await signIn(learner);
    const headers = await signIn(admin);
    const path = `/users/${learner.id}`;

    // A sign-in that is no longer fresh has to be confirmed with the password.
    await prisma.session.updateMany({ where: { userId: admin.id }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
    const refused = await ask(headers, 'GET', `${path}/data-export`);
    expect(refused.status).toBe(403);
    expect(JSON.stringify(await refused.json())).toContain('CONFIRMATION_REQUIRED');
    expect(await (await ask(headers, 'GET', '/auth/confirm')).json()).toEqual({ confirmed: false, needsCode: false });
    expect((await ask(headers, 'POST', '/auth/confirm', { password: 'wrong password' })).status).toBe(400);
    expect((await ask(headers, 'POST', '/auth/confirm', { password: PASSWORD })).status).toBe(204);

    const exported = await ask(headers, 'GET', `${path}/data-export`);
    expect([exported.status, exported.status === 200 ? null : await exported.clone().text()]).toEqual([200, null]);
    const data = (await exported.json()) as { profile: Record<string, unknown>; records: Record<string, unknown[]> };
    expect(data.profile).toMatchObject({ email: learner.email, phone: '+77010000000' });
    expect(Object.keys(data.records)).toEqual(expect.arrayContaining(['assignments', 'notifications', 'sessions', 'memberships']));
    expect(JSON.stringify(data)).not.toMatch(/password_?hash|token_?hash|refresh_?token/i);

    // Nobody else: not the person, not the administrator of another organization, not oneself, and not an active account.
    expect((await ask(await signIn(learner), 'GET', `${path}/data-export`)).status).toBe(403);
    const theirs = await signIn(stranger);
    expect((await ask(theirs, 'GET', `${path}/data-export`)).status).toBe(404);
    expect((await ask(theirs, 'POST', `${path}/anonymize`, { remove: true })).status).toBe(404);
    expect((await ask(headers, 'POST', `/users/${admin.id}/anonymize`, { remove: true })).status).toBe(409);
    expect((await ask(headers, 'POST', `${path}/anonymize`, { remove: true })).status).toBe(409);

    await prisma.user.update({ where: { id: learner.id }, data: { status: 'archived' } });
    expect((await ask(headers, 'POST', `${path}/anonymize`, { remove: false })).status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: learner.id } });
    expect(after).toMatchObject({ phone: null, deletedAt: null, status: 'archived', email: `removed-${learner.id}@anonymized.invalid` });
    expect(`${after.firstName} ${after.lastName}`).not.toContain('learner');
    expect(await prisma.notification.count({ where: { userId: learner.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: learner.id } })).toBe(0);
    // The learning record stays, under the anonymous name.
    expect(await prisma.assignment.count({ where: { userId: learner.id } })).toBe(1);
    const entries = await prisma.auditLog.findMany({ where: { organizationId, targetId: learner.id } });
    expect(JSON.stringify(entries)).not.toContain(learner.email);
    expect(entries.map((entry) => entry.action)).toEqual(expect.arrayContaining(['user.data_exported', 'user.anonymized']));

    // Repeating is safe; removing hides the card as well.
    expect((await ask(headers, 'POST', `${path}/anonymize`, { remove: true })).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: learner.id } })).deletedAt).not.toBeNull();
    expect((await ask(headers, 'POST', `${path}/anonymize`, { remove: true })).status).toBe(200);
  });

  it('lets a support specialist in for a term, with a second factor, and no longer', async () => {
    const admin = await createUser('support-admin', 'admin');
    const support = await createUser('support', 'admin');
    const headers = await signIn(admin);
    const open = await signIn(support);
    const path = `/users/${support.id}/access-term`;
    const soon = new Date(Date.now() + 3_600_000).toISOString();

    expect((await ask(headers, 'PUT', path, { until: new Date(Date.now() + 40 * 86_400_000).toISOString(), ticket: 'T-1' })).status).toBe(400);
    expect((await ask(headers, 'PUT', path, { until: soon })).status).toBe(400);
    expect((await ask(headers, 'PUT', `/users/${admin.id}/access-term`, { until: soon, ticket: 'T-1' })).status).toBe(409);
    expect((await ask(headers, 'PUT', path, { until: soon, ticket: 'T-1' })).status).toBe(200);
    expect(await (await ask(headers, 'GET', path)).json()).toEqual({ until: soon, ticket: 'T-1' });
    // The sign-in opened before the term is over; a new one asks to set up the second factor first.
    expect((await ask(open, 'GET', '/auth/me')).status).toBe(401);
    const login = () => fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email: support.email, password: PASSWORD }) });
    const second = (await (await login()).json()) as { accessToken?: string };
    expect(second.accessToken).toBeUndefined();

    // A finished term refuses the password; taking the limit off lets the person in as before.
    await prisma.user.update({ where: { id: support.id }, data: { accessUntil: new Date(Date.now() - 1000) } });
    expect((await login()).status).toBeGreaterThanOrEqual(400);
    expect((await ask(headers, 'PUT', path, { until: null })).status).toBe(200);
    expect((await ask(await signIn(support), 'GET', '/auth/me')).status).toBe(200);
    expect((await prisma.auditLog.findMany({ where: { organizationId, targetId: support.id } })).map((entry) => entry.action)).toEqual(expect.arrayContaining(['user.access_term_set', 'user.access_term_cleared']));
  });
});
