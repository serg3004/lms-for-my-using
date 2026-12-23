import type { Page } from '@playwright/test';

/** Stage 27.21: the list of spaces as a small fake, for the accessibility scan of the Spaces page (the owner's view and an ordinary administrator's). */
const orgId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const space = (id: string, name: string, color: string, extra: Record<string, unknown> = {}) => ({ id, name, slug: id, color, archived: false, current: false, users: 4, courses: 2, assignments: 4, admins: [{ id: `${id}-a`, name: 'Анна Админ', email: 'anna@example.invalid', owner: false, invited: false }, { id: `${id}-o`, name: 'Олег Владелец', email: 'oleg@example.invalid', owner: true, invited: false }], ...extra });

export async function installSpacesMocks(page: Page, options: { owner: boolean } = { owner: true }) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', organizationId: orgId, firstName: 'Олег', lastName: 'Владелец', email: 'oleg@example.invalid', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path === '/account/spaces') {
      const spaces = [space(orgId, 'Головной офис', '#4f46e5', { current: true }), ...(options.owner ? [space('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Склад', '#0f766e'), space('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Старый филиал', '#b45309', { archived: true })] : [])];
      return route.fulfill({ json: { accountName: 'Группа', isOwner: options.owner, owner: { name: 'Олег Владелец', email: 'oleg@example.invalid' }, currentOrganizationId: orgId, canCreate: options.owner, spaces } });
    }
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === `/organizations/${orgId}/theme`) return route.fulfill({ json: { themeSettings: {} } });
    return route.fulfill({ status: 404, json: { statusCode: 404, error: { code: 'NOT_FOUND', message: 'Not mocked' }, message: 'Not mocked' } });
  });
}
