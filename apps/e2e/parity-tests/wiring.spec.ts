import { test } from './lib/signed-in.js';
import { settle } from './lib/baseline.js';
import { openApp, routeState, viewportOf } from './lib/page.js';

import { appRoutes, roles, sees, views } from './lib/reference.js';

// Check 5, wiring: the screen has a route; the menu has its item; every role sees (or does not see) the page and the menu item as in the reference
// (`roles` of a screen in screens.json lists the roles that have the screen). Which API route stands behind a button is checked by the API's own audit
// (permission-catalog.audit.spec.ts: every route has a permission), it cannot be read from a page.
test.use({ viewport: viewportOf(1366) });

for (const role of roles) {
  test.describe(`проводка: роль ${role}`, () => {
    test.use({ as: role });

    test('меню', async ({ page }) => {
      await openApp(page, '/profile');
      const links = new Set(await page.locator('nav a[href], aside a[href]').evaluateAll((items) => items.map((item) => item.getAttribute('href') ?? '')));
      for (const view of views) {
        const wanted = sees(view, role, 'menu');
        const route = appRoutes[view.id]!;
        const gaps = wanted && !links.has(route) ? ['в меню нет пункта'] : !wanted && links.has(route) ? ['в меню лишний пункт'] : [];
        settle(`menu/${view.id}/${role}`, { gaps });
      }
    });

    for (const view of views) {
      test(`страница ${view.id}`, async ({ page }) => {
        await openApp(page, appRoutes[view.id]!);
        const state = await routeState(page);
        const wanted = sees(view, role);
        const gaps = state === 'notFound' ? ['маршрута нет (404)'] : wanted && state === 'forbidden' ? ['страница закрыта, а у эталона открыта'] : !wanted && state === 'ok' ? ['страница открыта, а у эталона закрыта'] : [];
        settle(`access/${view.id}/${role}`, { gaps });
      });
    }
  });
}
