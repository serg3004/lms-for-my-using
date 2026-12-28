import type { PrismaService } from '../../database/prisma.service.js';
import type { AuthService } from './auth.service.js';
import { GoogleLoginController } from './google-login.controller.js';
import { GoogleSettingsController } from './google-settings.controller.js';
import { GoogleSignInService } from './google-sign-in.service.js';
import { passwordDaysLeft } from './password-days-left.js';

const clientId = '123-abc.apps.googleusercontent.com';
const admin = { currentUser: { id: 'u1', organizationId: 'o1' } } as never;

function setup(stored: string | null = clientId) {
  const calls: string[] = [];
  const prisma = {
    organization: {
      findFirst: () => Promise.resolve({ googleClientId: stored }),
      findUniqueOrThrow: () => Promise.resolve({ googleClientId: stored }),
      update: ({ data }: { data: { googleClientId: string | null } }) => { calls.push(`client:${data.googleClientId}`); return Promise.resolve({}); },
    },
    auditLog: { create: ({ data }: { data: { summary: string } }) => { calls.push(data.summary); return Promise.resolve({}); } },
  } as unknown as PrismaService;
  const auth = {
    resolveLoginOrganizationId: (value: string) => value === 'demo' ? Promise.resolve('o1') : Promise.reject(new Error('unknown')),
    assertIpAllowed: () => { calls.push('address checked'); return Promise.resolve(); },
    signInByProvedEmail: (_organization: string, email: string | null) => { calls.push(`email:${email}`); return Promise.resolve({ twoFactor: 'verify' as const, challengeToken: 'c' }); },
  } as unknown as AuthService;
  const service = new GoogleSignInService(prisma, auth);
  return { calls, login: new GoogleLoginController(service), settings: new GoogleSettingsController(service) };
}

describe('sign-in with Google', () => {
  it('answers the button with the client ID of a known organization only', async () => {
    const { login } = setup();
    await expect(login.googleClient('demo')).resolves.toEqual({ clientId });
    await expect(login.googleClient('other')).resolves.toEqual({ clientId: null });
    await expect(login.googleClient(['demo'])).resolves.toEqual({ clientId: null });
  });

  it('lets the administrator turn it on and off, and writes that down', async () => {
    const { settings, calls } = setup(null);
    await expect(settings.get(admin)).resolves.toEqual({ clientId: '' });
    await expect(settings.save(admin, { clientId })).resolves.toEqual({ clientId });
    await settings.save(admin, { clientId: '' });
    expect(calls).toEqual([`client:${clientId}`, 'Turned on sign-in with Google', 'client:null', 'Turned off sign-in with Google']);
  });

  it('checks the address list first and passes no e-mail on for a token that does not verify', async () => {
    const { login, calls } = setup(null);
    const answer = await login.googleLogin({ organizationId: 'demo', idToken: 'x'.repeat(40), nonce: 'n'.repeat(20) }, { headers: {} }, {} as never);
    expect(answer).toEqual({ twoFactor: 'verify', challengeToken: 'c' });
    expect(calls).toEqual(['address checked', 'email:null']);
  });
});

describe('the days left of a password', () => {
  const claims = { sub: 'u1', organizationId: 'o1' };
  const db = (maxAgeDays: number, passwordChangedAt: Date | null) => ({
    user: { findFirst: () => Promise.resolve({ passwordChangedAt, createdAt: new Date(Date.now() - 100 * 86_400_000) }) },
    organization: { findUnique: () => Promise.resolve({ passwordMaxAgeDays: maxAgeDays }) },
  }) as unknown as PrismaService;

  it('is unknown when the organization sets no term', async () => {
    await expect(passwordDaysLeft(db(0, null), claims)).resolves.toEqual({ daysLeft: null });
  });

  it('counts from the last change and never goes below zero', async () => {
    await expect(passwordDaysLeft(db(90, new Date(Date.now() - 80 * 86_400_000)), claims)).resolves.toEqual({ daysLeft: 10 });
    await expect(passwordDaysLeft(db(90, null), claims)).resolves.toEqual({ daysLeft: 0 });
  });
});
