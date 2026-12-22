import type { Page } from '@playwright/test';

/** PR 493: the sign-in protection API as a small in-memory fake, so the security page is tested without a database. */
export const protectionOrgId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

export type ProtectionCalls = { saved: Array<Record<string, number>>; unlocked: string[]; qrSaved: Array<Record<string, unknown>>; securitySaved: Array<Record<string, unknown>>; policySaved: Array<Record<string, unknown>>; revokedAll: number };

export async function installLoginProtectionMocks(page: Page): Promise<ProtectionCalls> {
  const calls: ProtectionCalls = { saved: [], unlocked: [], qrSaved: [], securitySaved: [], policySaved: [], revokedAll: 0 };
  let security = { idleMinutes: 0, twoFactorRoles: [] as string[], allowedIpRanges: [] as string[], showUserSessions: true };
  let locked = [
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', email: 'aigul@example.invalid', firstName: 'Айгуль', lastName: 'Сергеева', middleName: null, loginLockedUntil: '2030-01-01T10:30:00.000Z' },
  ];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', organizationId: protectionOrgId, firstName: 'Админ', lastName: 'Системы', email: 'admin@example.invalid', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path.endsWith('/password-policy')) {
      if (request.method() === 'PATCH') {
        const body = JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;
        calls.policySaved.push(body);
        return route.fulfill({ json: body });
      }
      return route.fulfill({ json: { minLength: 10, historyCount: 3, requireUpper: false, requireLower: false, requireDigit: true, requireSpecial: false, forbidCommon: true, forbidPersonal: true, maxAgeDays: 0 } });
    }
    // Stage 27.19: two-step sign-in, idle logout, allowed addresses, the journal and "end all sessions".
    if (path.endsWith('/security-policy')) {
      if (request.method() === 'PATCH') {
        security = { ...security, ...(JSON.parse(request.postData() ?? '{}') as typeof security) };
        calls.securitySaved.push(security);
      }
      return route.fulfill({ json: security });
    }
    if (path.endsWith('/login-events')) return route.fulfill({ json: { items: [{ id: 'e1', outcome: 'success', deviceLabel: 'Chrome · Windows', ipMasked: '203.0.x.x', createdAt: '2030-01-01T09:00:00.000Z', userId: 'u1', userName: 'Админ Системы', userEmail: 'admin@example.invalid' }, { id: 'e2', outcome: 'failed', deviceLabel: 'Firefox · Linux', ipMasked: '198.51.x.x', createdAt: '2030-01-01T08:00:00.000Z', userId: 'u2', userName: 'Айгуль Сергеева', userEmail: 'aigul@example.invalid' }] } });
    if (path.endsWith('/sessions/revoke-all') && request.method() === 'POST') {
      calls.revokedAll += 1;
      return route.fulfill({ status: 201, json: { revoked: 3 } });
    }
    if (path === '/auth/me/two-factor') return route.fulfill({ json: { enabled: false, required: false, recoveryCodesLeft: 0 } });
    if (path.endsWith('/login-protection')) {
      if (request.method() === 'PATCH') {
        const body = JSON.parse(request.postData() ?? '{}') as Record<string, number>;
        calls.saved.push(body);
        return route.fulfill({ json: body });
      }
      return route.fulfill({ json: { maxFailures: 5, windowMinutes: 15, lockMinutes: 15, logRetentionDays: 90 } });
    }
    // PR 505: the policy of sign-in by QR.
    if (path.endsWith('/qr-login')) {
      if (request.method() === 'PATCH') {
        const body = JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;
        calls.qrSaved.push(body);
        return route.fulfill({ json: body });
      }
      return route.fulfill({ json: { enabled: false, sessionHours: 8, roles: ['learner', 'mentor', 'instructor'] } });
    }
    if (path === '/auth/me/profile') return route.fulfill({ json: { phone: null, locale: 'ru', timezone: 'Asia/Almaty', aboutMe: null, hasPhoto: false, version: 0 } });
    if (path === '/auth/me/sessions') return route.fulfill({ json: [{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', deviceLabel: 'Chrome · Windows', ipMasked: '203.0.x.x', createdAt: '2030-01-01T09:00:00.000Z', lastActiveAt: '2030-01-01T10:00:00.000Z', current: true }] });
    if (path === '/users/locked') return route.fulfill({ json: locked });
    if (path.endsWith('/unlock') && request.method() === 'POST') {
      const id = path.split('/')[2] ?? '';
      calls.unlocked.push(id);
      locked = locked.filter((user) => user.id !== id);
      return route.fulfill({ status: 201, json: { unlocked: true } });
    }
    return route.fulfill({ status: 404, json: { statusCode: 404, error: { code: 'NOT_FOUND', message: 'Not mocked' }, message: 'Not mocked' } });
  });
  return calls;
}
