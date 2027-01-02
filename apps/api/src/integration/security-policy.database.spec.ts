/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { currentStep, hotp } from '../modules/auth/two-factor.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 27.19: password rules and expiry, allowed addresses, idle logout, the second sign-in step, the journal — real HTTP stack and Postgres.
const PASSWORD = 'Policy1!Policy';

type Json = Record<string, unknown>;

describe('security policy — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;

  async function createUser(label: string, role: 'learner' | 'admin') {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${label}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: label, lastName: 'User' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    return { userId: user.id, email };
  }

  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as Json) : {};
    return { status: response.status, body: (parsed.data ?? parsed) as Json };
  };

  const signIn = (email: string, password = PASSWORD) => call('POST', '/auth/login', { organizationId, email, password });
  async function headersFor(email: string) {
    const result = await signIn(email);
    return { authorization: `Bearer ${result.body.accessToken}` };
  }
  const setOrganization = (data: Json) => prisma.organization.update({ where: { id: organizationId }, data });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../app.module.js');
    const { PrismaService: Prisma } = await import('../database/prisma.service.js');
    const { ApiExceptionFilter } = await import('../common/filters/api-exception.filter.js');
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(Prisma);
    const runId = randomUUID();
    organizationId = (await prisma.organization.create({ data: { name: `Security ${runId}`, slug: `security-${runId}` } })).id;
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.user.deleteMany({ where: { organizationId } });
        await prisma.organization.deleteMany({ where: { id: organizationId } });
      }
    } finally {
      await app?.close();
    }
  });

  it('keeps the composition rules and the password term, and checks a new password against them', async () => {
    const admin = await createUser('rules-admin', 'admin');
    const headers = await headersFor(admin.email);
    const path = `/organizations/${organizationId}/password-policy`;

    expect((await call('GET', path, undefined, headers)).body).toMatchObject({ minLength: 10, requireDigit: true, forbidCommon: true, forbidPersonal: true, maxAgeDays: 0, requireUpper: false });
    expect((await call('PATCH', path, { minLength: 12, historyCount: 3, maxAgeDays: 400 }, headers)).status).toBe(400);
    const saved = await call('PATCH', path, { minLength: 12, historyCount: 3, requireUpper: true, requireLower: true, requireSpecial: true, maxAgeDays: 90 }, headers);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ minLength: 12, requireUpper: true, requireLower: true, requireSpecial: true, maxAgeDays: 90 });
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'organization.password_policy_updated' } })).toBe(1);

    const change = (newPassword: string) => call('POST', '/auth/change-password', { currentPassword: PASSWORD, newPassword }, headers);
    expect((await change('alllowercase123')).status).toBe(400);
    expect((await change('NoSpecialChar123')).status).toBe(400);
    expect((await change('noupper-char-123!')).status).toBe(400);
    expect([200, 201]).toContain((await change('Fine-Password-123!')).status);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } })).passwordChangedAt).not.toBeNull();

    await call('PATCH', path, { minLength: 10, historyCount: 3, requireUpper: false, requireLower: false, requireSpecial: false, maxAgeDays: 0 }, await headersFor(admin.email).catch(() => headers));
    await setOrganization({ passwordMinLength: 10, passwordRequireUpper: false, passwordRequireLower: false, passwordRequireSpecial: false, passwordMaxAgeDays: 0 });
  });

  it('asks for a new password when the old one is older than the term', async () => {
    const person = await createUser('old-password', 'learner');
    await setOrganization({ passwordMaxAgeDays: 30 });
    await prisma.user.update({ where: { id: person.userId }, data: { passwordChangedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) } });
    const expired = await signIn(person.email);
    expect(expired.body.user.mustChangePassword).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: person.userId } })).mustChangePassword).toBe(true);

    const fresh = await createUser('new-password', 'learner');
    await prisma.user.update({ where: { id: fresh.userId }, data: { passwordChangedAt: new Date() } });
    expect((await signIn(fresh.email)).body.user.mustChangePassword).toBe(false);
    await setOrganization({ passwordMaxAgeDays: 0 });
  });

  it('saves the sign-in rules, refuses a list that locks the administrator out, and blocks addresses that are not listed', async () => {
    const admin = await createUser('ip-admin', 'admin');
    const person = await createUser('ip-person', 'learner');
    const headers = await headersFor(admin.email);
    const path = `/organizations/${organizationId}/security-policy`;

    expect((await call('GET', path, undefined, headers)).body).toEqual({ idleMinutes: 0, twoFactorRoles: [], allowedIpRanges: [], showUserSessions: true });
    const wrong = await call('PATCH', path, { idleMinutes: 30, twoFactorRoles: [], allowedIpRanges: ['10.0.0.0/33'], showUserSessions: true }, headers);
    expect(wrong.status).toBe(400);
    expect(JSON.stringify(wrong.body)).toContain('SECURITY_IP_RULE_INVALID');
    const lockout = await call('PATCH', path, { idleMinutes: 30, twoFactorRoles: [], allowedIpRanges: ['203.0.113.0/24'], showUserSessions: true }, headers);
    expect(lockout.status).toBe(400);
    expect(JSON.stringify(lockout.body)).toContain('SECURITY_IP_LOCKOUT');
    expect((await call('PATCH', path, { idleMinutes: 30, twoFactorRoles: ['learner'], allowedIpRanges: ['127.0.0.1', '203.0.113.0/24'], showUserSessions: true }, headers)).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'organization.security_policy_updated' } })).toBe(1);
    expect((await call('PATCH', path, { idleMinutes: 0, twoFactorRoles: [], allowedIpRanges: [], showUserSessions: true }, headers)).status).toBe(200);

    await setOrganization({ allowedIpRanges: ['203.0.113.0/24'] });
    const blocked = await signIn(person.email);
    expect(blocked.status).toBe(403);
    expect(JSON.stringify(blocked.body)).toContain('AUTH_IP_NOT_ALLOWED');
    await setOrganization({ allowedIpRanges: ['::ffff:127.0.0.0/8', '127.0.0.0/8', '::1'] });
    expect((await signIn(person.email)).status).toBe(201);
    await setOrganization({ allowedIpRanges: [] });
  });

  it('ends a session that was idle for too long and hides the own sessions when the policy says so', async () => {
    const person = await createUser('idle', 'learner');
    await setOrganization({ sessionIdleMinutes: 5 });
    const headers = await headersFor(person.email);
    expect((await call('GET', '/auth/me', undefined, headers)).status).toBe(200);

    await prisma.session.updateMany({ where: { userId: person.userId }, data: { lastActiveAt: new Date(Date.now() - 10 * 60_000) } });
    expect((await call('GET', '/auth/me', undefined, headers)).status).toBe(401);
    expect((await prisma.session.findFirstOrThrow({ where: { userId: person.userId } })).revokedAt).not.toBeNull();

    await setOrganization({ sessionIdleMinutes: 0, showUserSessions: false });
    const again = await headersFor(person.email);
    expect((await call('GET', '/auth/me/sessions', undefined, again)).body).toEqual([]);
    await setOrganization({ showUserSessions: true });
    expect(Array.isArray((await call('GET', '/auth/me/sessions', undefined, again)).body)).toBe(true);
  });

  it('keeps a person who is at work signed in under a one-minute idle limit', async () => {
    const person = await createUser('busy', 'learner');
    await setOrganization({ sessionIdleMinutes: 1 });
    const headers = await headersFor(person.email);
    await prisma.session.updateMany({ where: { userId: person.userId }, data: { lastActiveAt: new Date(Date.now() - 45_000) } });

    expect((await call('GET', '/auth/me', undefined, headers)).status).toBe(200);
    // The request counts as activity: the minute starts again, so the next requests do not run into the old mark.
    const { lastActiveAt } = await prisma.session.findFirstOrThrow({ where: { userId: person.userId } });
    expect(Date.now() - lastActiveAt.getTime()).toBeLessThan(10_000);
    await setOrganization({ sessionIdleMinutes: 0 });
  });

  it('asks the roles that need it for a code: enrolment, codes that work once, recovery codes and the administrator reset', async () => {
    const admin = await createUser('tf-admin', 'admin');
    const person = await createUser('tf-person', 'learner');
    const adminHeaders = await headersFor(admin.email);
    await setOrganization({ twoFactorRoles: ['learner'] });

    const first = await signIn(person.email);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ twoFactor: 'setup' });
    expect(first.body.accessToken).toBeUndefined();
    const challengeToken = first.body.challengeToken as string;

    const setup = await call('POST', '/auth/login/2fa/setup', { challengeToken });
    expect(setup.body.otpauthUri).toContain('otpauth://totp/');
    const secret = setup.body.secret as string;
    expect((await call('POST', '/auth/login/2fa/confirm', { challengeToken, code: '000000' })).status).toBe(401);
    const confirmed = await call('POST', '/auth/login/2fa/confirm', { challengeToken, code: hotp(secret, currentStep()) });
    expect(confirmed.body.accessToken).toBeTruthy();
    expect(confirmed.body.recoveryCodes).toHaveLength(8);
    const recoveryCodes = confirmed.body.recoveryCodes as string[];

    const second = await signIn(person.email);
    expect(second.body).toMatchObject({ twoFactor: 'verify' });
    const wrong = await call('POST', '/auth/login/2fa', { challengeToken: second.body.challengeToken, code: '123456' });
    expect(wrong.status).toBe(401);
    const code = hotp(secret, currentStep() + 1);
    const ok = await call('POST', '/auth/login/2fa', { challengeToken: second.body.challengeToken, code });
    expect(ok.body.accessToken).toBeTruthy();
    const replay = await signIn(person.email);
    expect((await call('POST', '/auth/login/2fa', { challengeToken: replay.body.challengeToken, code })).status).toBe(401);

    const withRecovery = await signIn(person.email);
    expect((await call('POST', '/auth/login/2fa', { challengeToken: withRecovery.body.challengeToken, code: recoveryCodes[0] })).body.accessToken).toBeTruthy();
    const again = await signIn(person.email);
    expect((await call('POST', '/auth/login/2fa', { challengeToken: again.body.challengeToken, code: recoveryCodes[0] })).status).toBe(401);

    const personHeaders = { authorization: `Bearer ${ok.body.accessToken}` };
    expect((await call('GET', '/auth/me/two-factor', undefined, personHeaders)).body).toMatchObject({ enabled: true, required: true });
    expect((await call('POST', '/auth/me/two-factor/disable', { password: PASSWORD }, personHeaders)).status).toBe(409);

    expect((await call('POST', `/users/${person.userId}/two-factor/reset`, undefined, adminHeaders)).status).toBe(201);
    expect(await prisma.userTwoFactor.count({ where: { userId: person.userId } })).toBe(0);
    expect((await signIn(person.email)).body).toMatchObject({ twoFactor: 'setup' });
    expect(await prisma.auditLog.count({ where: { organizationId, action: { in: ['user.two_factor_enabled', 'user.two_factor_reset', 'user.two_factor_recovery_used'] } } })).toBe(3);

    await setOrganization({ twoFactorRoles: [] });
    expect((await signIn(person.email)).body.accessToken).toBeTruthy();
  });

  it('shows the organization sign-in journal and ends the sessions of everyone else', async () => {
    const admin = await createUser('journal-admin', 'admin');
    const person = await createUser('journal-person', 'learner');
    const adminHeaders = await headersFor(admin.email);
    await signIn(person.email, 'wrong-password-123');
    const personHeaders = await headersFor(person.email);

    const events = await call('GET', `/organizations/${organizationId}/login-events?limit=20`, undefined, adminHeaders);
    expect(events.status).toBe(200);
    expect(events.body.items.some((item: Json) => item.userId === person.userId && item.outcome === 'failed')).toBe(true);
    expect(events.body.items.some((item: Json) => item.userId === person.userId && item.outcome === 'success' && item.userName)).toBe(true);
    expect((await call('GET', `/organizations/${organizationId}/login-events`, undefined, personHeaders)).status).toBe(403);

    expect((await call('POST', `/organizations/${organizationId}/sessions/revoke-all`, undefined, personHeaders)).status).toBe(403);
    const revoked = await call('POST', `/organizations/${organizationId}/sessions/revoke-all`, undefined, adminHeaders);
    expect(revoked.status).toBe(201);
    expect(revoked.body.revoked).toBeGreaterThan(0);
    expect((await call('GET', '/auth/me', undefined, personHeaders)).status).toBe(401);
    expect((await call('GET', '/auth/me', undefined, adminHeaders)).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'user.sessions_revoked_all' } })).toBe(1);
  });
});
