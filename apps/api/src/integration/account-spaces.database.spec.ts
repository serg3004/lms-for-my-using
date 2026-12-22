/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 27.21: spaces of one account through the real HTTP stack and Postgres: the owner creates, switches, archives; nothing crosses a space border.
const PASSWORD = 'Spaces12345!';

describe('account spaces — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let accountId: string;
  let identityId: string;
  let orgA: string;
  const orgs: string[] = [];
  const emails = new Map<string, string>();

  async function createUser(organizationId: string, label: string, role: 'admin' | 'learner', identity?: string) {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${label}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: label, lastName: 'Space', ...(identity ? { accountIdentityId: identity } : {}) } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    emails.set(user.id, email);
    return user.id;
  }

  async function login(organizationId: string, userId: string) {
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
    accountId = (await prisma.account.create({ data: { name: `Account ${runId}` } })).id;
    identityId = (await prisma.accountIdentity.create({ data: { accountId, isOwner: true } })).id;
    orgA = (await prisma.organization.create({ data: { name: `Space A ${runId}`, slug: `space-a-${runId}`, accountId } })).id;
    orgs.push(orgA);
  });

  afterAll(async () => {
    try {
      for (const id of orgs) {
        await prisma.auditLog.deleteMany({ where: { organizationId: id } });
        await prisma.session.deleteMany({ where: { organizationId: id } });
        await prisma.course.deleteMany({ where: { organizationId: id } });
        await prisma.user.deleteMany({ where: { organizationId: id } });
        await prisma.organization.deleteMany({ where: { id } });
      }
      await prisma.accountIdentity.deleteMany({ where: { accountId } });
      await prisma.account.deleteMany({ where: { id: accountId } });
    } finally {
      await app?.close();
    }
  });

  it('lets only the account owner create, enter, rename, archive and restore spaces, and keeps the data of the spaces apart', async () => {
    const ownerId = await createUser(orgA, 'owner', 'admin', identityId);
    const plainAdminId = await createUser(orgA, 'plain', 'admin');
    const ownerA = await login(orgA, ownerId);
    const plainA = await login(orgA, plainAdminId);
    const courseA = await prisma.course.create({ data: { organizationId: orgA, title: 'Course of A', slug: `course-a-${randomUUID()}` } });

    // An administrator who is not the owner sees only their own space and cannot change anything.
    const plainList = await json(await call('GET', '/account/spaces', plainA));
    expect(plainList['isOwner']).toBe(false);
    expect(plainList['spaces']).toHaveLength(1);
    expect((await call('POST', '/account/spaces', plainA, { name: 'Nope' })).status).toBe(403);
    expect((await call('POST', '/auth/switch-organization', plainA, { organizationId: orgA })).status).toBe(403);

    // The owner creates a space: it is empty, the owner is its administrator, and the row has no password of its own.
    const created = await call('POST', '/account/spaces', ownerA, { name: 'Склад', color: '#0ea5e9' });
    expect(created.status).toBeLessThan(300);
    const orgB = (await json(created))['id'] as string;
    orgs.push(orgB);
    const spaceB = await prisma.organization.findUniqueOrThrow({ where: { id: orgB } });
    expect(spaceB.accountId).toBe(accountId);
    expect(spaceB.spaceColor).toBe('#0ea5e9');
    expect(await prisma.course.count({ where: { organizationId: orgB } })).toBe(0);
    const rowB = await prisma.user.findFirstOrThrow({ where: { organizationId: orgB }, select: { id: true, passwordHash: true, accountIdentityId: true } });
    expect(rowB.accountIdentityId).toBe(identityId);
    const ownerRow = await prisma.user.findUniqueOrThrow({ where: { id: ownerId }, select: { passwordHash: true } });
    expect(rowB.passwordHash).not.toBe(ownerRow.passwordHash);
    expect(await prisma.membership.count({ where: { organizationId: orgB, userId: rowB.id, role: 'admin' } })).toBe(1);

    const list = await json(await call('GET', '/account/spaces', ownerA));
    expect(list['isOwner']).toBe(true);
    expect((list['spaces'] as Array<{ id: string }>).map((item) => item.id).sort()).toEqual([orgA, orgB].sort());
    // The plain administrator of A still sees only A.
    expect(await json(await call('GET', '/account/spaces', plainA)).then((body) => (body['spaces'] as unknown[]).length)).toBe(1);

    // Switching gives a session of the owner's row in B; the course of A is not reachable from there and the other way round.
    const switched = await call('POST', '/auth/switch-organization', ownerA, { organizationId: orgB });
    expect(switched.status).toBeLessThan(300);
    const tokenB = (await json(switched))['accessToken'] as string;
    const headersB = { authorization: `Bearer ${tokenB}`, 'content-type': 'application/json' };
    const me = await json(await call('GET', '/auth/me', headersB));
    expect(me['organizationId']).toBe(orgB);
    expect(me['roles']).toContain('admin');
    expect((await call('GET', `/courses/${courseA.id}`, headersB)).status).toBeGreaterThanOrEqual(403);
    const courseB = await prisma.course.create({ data: { organizationId: orgB, title: 'Course of B', slug: `course-b-${randomUUID()}` } });
    expect((await call('GET', `/courses/${courseB.id}`, ownerA)).status).toBeGreaterThanOrEqual(403);
    expect((await call('GET', `/courses/${courseB.id}`, headersB)).status).toBe(200);

    // Rename and colour.
    expect((await call('PATCH', `/account/spaces/${orgB}`, ownerA, { name: 'Склад 2', color: '#22c55e' })).status).toBeLessThan(300);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: orgB } })).name).toBe('Склад 2');

    // An administrator of the space: invited, then removed; the owner's own row stays.
    const invited = await call('POST', `/account/spaces/${orgB}/admins`, ownerA, { email: `boss-${randomUUID()}@example.test`, firstName: 'Boss', lastName: 'Space' });
    expect(invited.status).toBeLessThan(300);
    const bossId = (await json(invited))['id'] as string;
    expect(await prisma.membership.count({ where: { organizationId: orgB, userId: bossId, role: 'admin' } })).toBe(1);
    expect((await call('DELETE', `/account/spaces/${orgB}/admins/${bossId}`, ownerA)).status).toBe(200);
    expect(await prisma.membership.count({ where: { organizationId: orgB, userId: bossId, role: 'admin' } })).toBe(0);
    expect((await call('DELETE', `/account/spaces/${orgB}/admins/${rowB.id}`, ownerA)).status).toBe(409);

    // Archive: not the space the owner stands in; the sessions of the space end, nobody can enter, restore brings it back.
    expect((await call('POST', `/account/spaces/${orgB}/archive`, headersB)).status).toBe(409);
    expect((await call('POST', `/account/spaces/${orgB}/archive`, ownerA)).status).toBeLessThan(300);
    expect((await call('GET', '/auth/me', headersB)).status).toBe(401);
    expect((await call('POST', '/auth/switch-organization', ownerA, { organizationId: orgB })).status).toBe(404);
    expect((await call('POST', `/account/spaces/${orgB}/restore`, ownerA)).status).toBeLessThan(300);
    expect((await call('POST', '/auth/switch-organization', ownerA, { organizationId: orgB })).status).toBeLessThan(300);

    // Every step is in the audit log.
    const actions = (await prisma.auditLog.findMany({ where: { organizationId: { in: [orgA, orgB] }, action: { startsWith: 'account.' } }, select: { action: true } })).map((row) => row.action);
    for (const action of ['account.space_created', 'account.space_updated', 'account.space_admin_added', 'account.space_admin_removed', 'account.space_archived', 'account.space_restored', 'account.space_switched']) expect(actions).toContain(action);
  }, 90_000);

  it('does not let a person of another account reach or enter the spaces', async () => {
    const runId = randomUUID();
    const otherAccount = await prisma.account.create({ data: { name: `Other ${runId}` } });
    const otherIdentity = await prisma.accountIdentity.create({ data: { accountId: otherAccount.id, isOwner: true } });
    const otherOrg = await prisma.organization.create({ data: { name: `Other ${runId}`, slug: `other-${runId}`, accountId: otherAccount.id } });
    orgs.push(otherOrg.id);
    const strangerId = await createUser(otherOrg.id, 'stranger', 'admin', otherIdentity.id);
    const stranger = await login(otherOrg.id, strangerId);
    const list = await json(await call('GET', '/account/spaces', stranger));
    expect((list['spaces'] as Array<{ id: string }>).map((item) => item.id)).toEqual([otherOrg.id]);
    expect((await call('POST', '/auth/switch-organization', stranger, { organizationId: orgA })).status).toBe(404);
    expect((await call('PATCH', `/account/spaces/${orgA}`, stranger, { name: 'Hijack' })).status).toBe(404);
    expect((await call('POST', `/account/spaces/${orgA}/archive`, stranger)).status).toBe(404);
    await prisma.accountIdentity.deleteMany({ where: { id: otherIdentity.id } }).catch(() => undefined);
  }, 60_000);
});
