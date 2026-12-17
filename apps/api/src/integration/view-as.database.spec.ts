/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 27.7: an administrator looks at a colleague's screens in view-only mode, through the real HTTP stack and Postgres.
const PASSWORD = 'ViewAs12345!';

describe('view as another person (view only) — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;
  const emails = new Map<string, string>();

  async function createUser(label: string, role: 'admin' | 'learner') {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${label}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: label, lastName: 'User' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    emails.set(user.id, email);
    return user.id;
  }

  async function headersFor(userId: string) {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email: emails.get(userId), password: PASSWORD }) });
    const body = (await response.json()) as { accessToken?: string; data?: { accessToken: string } };
    return { authorization: `Bearer ${body.accessToken ?? body.data?.accessToken}`, 'content-type': 'application/json' };
  }

  const call = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const json = async (response: Response) => { const body = (await response.json()) as { data?: unknown }; // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (body.data ?? body) as Record<string, any>; };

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
    organizationId = (await prisma.organization.create({ data: { name: `View as ${runId}`, slug: `view-as-${runId}` } })).id;
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.session.deleteMany({ where: { organizationId } });
        await prisma.user.deleteMany({ where: { organizationId } });
        await prisma.organization.deleteMany({ where: { id: organizationId } });
      }
    } finally {
      await app?.close();
    }
  });

  it('shows the person the way they see it, refuses changes, and writes start and end to the audit log', async () => {
    const adminId = await createUser('admin', 'admin');
    const learnerId = await createUser('learner', 'learner');
    const admin = await headersFor(adminId);

    const started = await call('POST', '/auth/view-as/start', admin, { userId: learnerId });
    expect(started.status).toBeLessThan(300);
    const startedBody = await json(started);
    const viewAs = { ...admin, 'x-view-as': startedBody['viewAsToken'] as string };
    expect(startedBody['user'].id).toBe(learnerId);

    const me = await json(await call('GET', '/auth/me', viewAs));
    expect(me['id']).toBe(learnerId);
    expect(me['roles']).toEqual(['learner']);
    expect(me['viewAs'].actorId).toBe(adminId);
    expect((await json(await call('GET', '/auth/me', admin)))['id']).toBe(adminId);

    // The administrator's own screens are closed while looking through the learner's eyes.
    expect((await call('GET', '/users', admin)).status).toBe(200);
    expect((await call('GET', '/users', viewAs)).status).toBe(403);

    // View only: any change is refused with its own code, before any role check.
    const change = await call('POST', '/courses', viewAs, { title: 'Nope' });
    expect(change.status).toBe(403);
    expect(JSON.stringify(await change.json())).toContain('VIEW_AS_READ_ONLY');

    expect((await json(await call('POST', '/auth/view-as/end', viewAs)))['ended']).toBe(true);
    const actions = (await prisma.auditLog.findMany({ where: { organizationId, actorId: adminId, targetId: learnerId } })).map((row) => row.action).sort();
    expect(actions).toEqual(['user.view_as_ended', 'user.view_as_started']);
  });

  it('is open only to an administrator, for a person of the same organization, and only with their own token', async () => {
    const adminId = await createUser('admin', 'admin');
    const otherAdminId = await createUser('admin2', 'admin');
    const learnerId = await createUser('learner', 'learner');
    const admin = await headersFor(adminId);
    const otherAdmin = await headersFor(otherAdminId);
    const learner = await headersFor(learnerId);

    expect((await call('POST', '/auth/view-as/start', learner, { userId: adminId })).status).toBe(403);
    expect((await call('POST', '/auth/view-as/start', admin, { userId: adminId })).status).toBe(403);
    expect((await call('POST', '/auth/view-as/start', admin, { userId: randomUUID() })).status).toBe(404);

    const token = (await json(await call('POST', '/auth/view-as/start', admin, { userId: learnerId })))['viewAsToken'] as string;
    // A token of one administrator does not work for another, and a learner cannot use it at all.
    expect((await call('GET', '/auth/me', { ...otherAdmin, 'x-view-as': token })).status).toBe(403);
    expect((await call('GET', '/auth/me', { ...learner, 'x-view-as': token })).status).toBe(403);
    expect((await call('GET', '/auth/me', { ...admin, 'x-view-as': 'garbage' })).status).toBe(403);
  });
});
