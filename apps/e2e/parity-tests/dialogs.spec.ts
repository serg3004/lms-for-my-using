import type { Page, Request } from '@playwright/test';
import { test } from './lib/signed-in.js';
import { settle } from './lib/baseline.js';
import { allModesMissing, lookAtAllModes } from './lib/look.js';
import { haystack, missingItems } from './lib/match.js';
import { clickLabel, dialogText, openApp, routeState, viewportOf } from './lib/page.js';

import { appRoutes, dialogs, openers, sizes, type Opener, type RefScreen } from './lib/reference.js';

// Check 3, windows: each of the 60 windows is opened in the app by the same actions as in the reference (data/dialog-openers.json, every chain is
// checked against the reference itself), must show the title, the buttons and the fields of the reference window, and is looked at like a screen
// (three sizes, four theme modes).
const dialogOpen = (page: Page) => page.locator('[role=dialog], dialog[open]').first();

/** Counts the requests to the server from now on; the returned call waits until all of them are answered and the screen is redrawn. */
function answers(page: Page) {
  const pending = new Set<Request>();
  const started = (request: Request) => { if (request.resourceType() === 'fetch' || request.resourceType() === 'xhr') pending.add(request); };
  const ended = (request: Request) => pending.delete(request);
  page.on('request', started).on('requestfinished', ended).on('requestfailed', ended);
  return async () => {
    for (let waited = 0; pending.size > 0 && waited < 10_000; waited += 100) await page.waitForTimeout(100);
    page.off('request', started).off('requestfinished', ended).off('requestfailed', ended);
    await page.waitForTimeout(250);
  };
}

/** Opens the window; returns what is wrong when it cannot be opened. */
async function open(page: Page, opener: Opener): Promise<string | null> {
  if (!opener.steps) return 'нет входа: ' + (opener.note ?? 'не описан');
  const mock = opener.mock;
  // Saving is answered too (the page saves what it was told), so nothing of the mocked state reaches the database.
  if (mock) await page.route(mock.url, (route) => route.fulfill({ json: route.request().method() === 'GET' ? mock.body : route.request().postDataJSON() }));
  await openApp(page, appRoutes[opener.view]!);
  if ((await routeState(page)) === 'notFound') return 'страница, с которой открывается окно, не найдена (404)';
  const answered = answers(page);
  for (const step of opener.steps) {
    if (!(await clickLabel(page, step))) return `нет кнопки «${typeof step === 'string' ? step : step.key}»`;
  }
  // The last click may ask the server first: a report is made, then its window replaces the one it was ordered in. Look only after the answer.
  await answered();
  // One check only: between the two windows there is a moment with none open, and a second look could fall into it.
  const shown = await dialogOpen(page).waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
  if (!shown) return 'окно не открылось';
  // A window that reads its data after it opens marks itself busy: it is looked at only when the data is there.
  await page.waitForFunction(() => !document.querySelector(':is([role=dialog], dialog[open]) :is([aria-busy="true"], .ui-state--loading)'), undefined, { timeout: 10_000 }).catch(() => undefined);

  return null;
}

async function compose(page: Page, dialog: RefScreen) {
  const onWindow = haystack(await dialogText(page));
  const wanted: [string, string][] = [
    ['название', dialog.composition.title ?? ''],
    ...(dialog.composition.buttons ?? []).map((item): [string, string] => ['кнопка', item]),
    ...(dialog.composition.fields ?? []).map((item): [string, string] => ['поле', item]),
  ];
  const gaps = wanted.filter(([, item]) => item && missingItems([item], onWindow).length > 0).map(([kind, item]) => `${kind}: ${item}`);
  settle(`dialogs/${dialog.id}`, { gaps: [...new Set(gaps)], total: wanted.filter(([, item]) => item).length });
}

for (const dialog of dialogs) {
  const opener = openers[dialog.id.replace(/^dlg-/, '')]!;
  test.describe(`окно: ${dialog.id}`, () => {
    test.use({ as: /^pt/.test(opener.view) || opener.view === 'portal' ? 'manager' : 'admin' });

    test(dialog.title ?? dialog.id, async ({ page, context }) => {
      for (const size of sizes) {
        await page.setViewportSize(viewportOf(size));
        const problem = await open(page, opener);
        if (problem) {
          if (size === sizes[0]) settle(`dialogs/${dialog.id}`, { gaps: [problem] });
          allModesMissing(`dialogs-look/${dialog.id}`, size, problem);
          continue;
        }
        if (size === sizes[0]) await compose(page, dialog);
        await lookAtAllModes(page, context, dialog, size, `dialogs-look/${dialog.id}`);
      }
    });
  });
}
