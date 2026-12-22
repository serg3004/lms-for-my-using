import type { Page } from '@playwright/test';

/** Stage 27.20: the appearance, the AI settings and the helper profile as a small in-memory fake. */
export const lookOrgId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

export type LookCalls = { themeSaved: Array<Record<string, unknown>>; aiSaved: Array<Record<string, unknown>>; asked: Array<Record<string, unknown>>; prefs: Array<Record<string, unknown>> };

export async function installLookAiMocks(page: Page): Promise<LookCalls> {
  const calls: LookCalls = { themeSaved: [], aiSaved: [], asked: [], prefs: [] };
  let theme: Record<string, unknown> = {};
  const profile = { name: 'Лумо', style: 'friendly', model: 'balanced', languages: ['ru', 'en', 'kk', 'zh'], instruction: '', sources: { materials: true, courses: true }, roles: ['admin', 'manager', 'instructor', 'mentor', 'learner'], noPersonalData: true };
  let ai: Record<string, unknown> = { enabled: false, features: [], monthlyLimit: 200, dailyUserLimit: 20, providerConfigured: true, consentVersion: 1, consent: { accepted: false, current: false, version: null, at: null, by: null }, profile, sources: { materials: 12, courses: 4 } };
  const days = Array.from({ length: 14 }, (_, index) => ({ date: `2030-01-${String(index + 1).padStart(2, '0')}`, count: index % 3 }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const body = () => JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;
    if (path === '/auth/me') return route.fulfill({ json: { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', organizationId: lookOrgId, firstName: 'Админ', lastName: 'Системы', email: 'admin@example.invalid', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path === '/auth/me/preferences' && request.method() === 'PATCH') { calls.prefs.push(body()); return route.fulfill({ json: {} }); }
    if (path === `/organizations/${lookOrgId}/theme`) {
      if (request.method() === 'PATCH' || request.method() === 'PUT') { theme = { ...theme, ...body() }; calls.themeSaved.push(theme); }
      return route.fulfill({ json: { themeSettings: theme } });
    }
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === '/ai/settings') {
      if (request.method() === 'PUT') {
        const input = body();
        calls.aiSaved.push(input);
        ai = { ...ai, ...input, consent: input['consent'] ? { accepted: true, current: true, version: 1, at: '2030-01-01T10:00:00.000Z', by: { id: 'a', name: 'Админ Системы' } } : ai['consent'] };
      }
      return route.fulfill({ json: ai });
    }
    if (path === '/ai/usage') return route.fulfill({ json: { month: { used: 3, limit: 200, byFeature: { ask: 3 } }, days, recent: [{ id: 'l1', at: '2030-01-01T10:00:00.000Z', feature: 'ask', outcome: 'ok', inputChars: 20, outputChars: 40, durationMs: 120, user: { id: 'u1', name: 'Анна Автор' } }] } });
    if (path === '/ai/ask') { calls.asked.push(body()); return route.fulfill({ json: { text: 'Это ответ помощника.' } }); }
    return route.fulfill({ status: 404, json: { statusCode: 404, error: { code: 'NOT_FOUND', message: 'Not mocked' }, message: 'Not mocked' } });
  });
  return calls;
}
