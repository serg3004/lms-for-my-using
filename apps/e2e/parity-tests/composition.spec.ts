import { test } from './lib/signed-in.js';
import { settle } from './lib/baseline.js';
import { haystack, missingItems } from './lib/match.js';
import { mainText, openApp, routeState, viewportOf } from './lib/page.js';
import { viewRole } from './lib/people.js';
import { appRoutes, views } from './lib/reference.js';

// Check 1, composition: every heading, button, tab, field and column that the reference shows on a screen has to be on the app page.
test.use({ viewport: viewportOf(1366) });

for (const view of views) {
  test.describe(`состав: ${view.id}`, () => {
    test.use({ as: viewRole(view) });

    test(view.title, async ({ page }) => {
      await openApp(page, appRoutes[view.id]!);
      const wanted = [
        ...(view.composition.headings ?? []).map((item) => ['заголовок', item]),
        ...(view.composition.buttons ?? []).map((item) => ['кнопка', item]),
        ...(view.composition.tabs ?? []).map((item) => ['вкладка', item]),
        ...(view.composition.fields ?? []).map((item) => ['поле', item]),
        ...(view.composition.columns ?? []).map((item) => ['колонка', item]),
      ] as [string, string][];
      if ((await routeState(page)) === 'notFound') {
        settle(`composition/${view.id}`, { gaps: ['страница не найдена (404)'], total: wanted.length });
        return;
      }
      const onPage = haystack(await mainText(page));
      const gaps = wanted.filter(([, item]) => missingItems([item], onPage).length > 0).map(([kind, item]) => `${kind}: ${item}`);
      settle(`composition/${view.id}`, { gaps: [...new Set(gaps)], total: new Set(wanted.map(([kind, item]) => `${kind}: ${item}`)).size });
    });
  });
}
