import { test } from './lib/signed-in.js';
import { allModesMissing, lookAtAllModes } from './lib/look.js';
import { frozenNews } from './lib/news.js';
import { openApp, routeState, viewportOf } from './lib/page.js';
import { viewRole } from './lib/people.js';
import { appRoutes, sizes, views } from './lib/reference.js';

// Check 2 for the 45 screens: every size and all four theme modes (see lib/look.ts).
for (const view of views) {
  for (const size of sizes) {
    test.describe(`вид: ${view.id} ${size}`, () => {
      test.use({ as: viewRole(view), viewport: viewportOf(size) });

      test('четыре режима темы', async ({ page, context }) => {
        if (view.id === 'whatsnew') await frozenNews(page);
        await openApp(page, appRoutes[view.id]!);
        if ((await routeState(page)) === 'notFound') return allModesMissing(`appearance/${view.id}`, size, 'страница не найдена (404)');
        await lookAtAllModes(page, context, view, size, `appearance/${view.id}`);
      });
    });
  }
}
