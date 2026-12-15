import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { longreadEditorServer } from '../../fixtures/longread-editor.js';
import { longreadReaderServer } from '../../fixtures/longread-reader.js';

// "Check against the mockup" for the longread module (PR 633). The reference is the artifact "Редактор лонгридов ЛМС":
// snapshots, the source `mockup.html` and the measured geometry are in apps/e2e/mockup-reference/archive/ (archived in PR 643, not run). The geometry is compared by numbers
// (shares of the content width: where the panels stand and how wide they are, the table columns, the smallest text), never pixel by pixel:
// the app has its own shell with a side menu and real data. A rule or a screen listed with a later PR is skipped until that PR;
// scripts/check-mockup-rules.mjs fails CI when a rule or a screen is removed, postponed or `currentPr` goes down.
// LONGREAD_MEASURE=1 writes what the app looks like now to test-results/longread-app-layout.json: that is how the list of differences
// in docs/product/future/LONGREAD_MOCKUP_PLAN.md was made.
const referenceDir = fileURLToPath(new URL('../../mockup-reference/archive/', import.meta.url));
type Share = { x: number; w: number };
type Geometry = { fill: number; panels: Record<string, Share>; minFont: number; columns?: string[]; dialog?: { w: number } };
const config = JSON.parse(readFileSync(`${referenceDir}longread-rules.json`, 'utf8')) as { currentPr: number; rules: { name: string; fromPr: number }[]; screens: { name: string; fromPr: number }[] };
const reference = JSON.parse(readFileSync(`${referenceDir}longread-layout.json`, 'utf8')) as Record<string, Geometry>;
const currentPr = config.currentPr;
const widths = [360, 768, 1366, 1536, 1920] as const;
const allScreens = ['library', 'library-create', 'library-import', 'editor-chapter1', 'editor-exercise-selected', 'editor-video-selected', 'editor-chapter3', 'editor-gallery', 'editor-templates',
  'editor-settings-reading', 'editor-settings-look', 'editor-phone', 'editor-photos', 'dialog-publish', 'dialog-translations', 'dialog-access', 'dialog-collab', 'dialog-exchange',
  'dialog-usedin', 'preview-photos', 'preview-dark', 'preview-phone', 'reader-chapter1', 'reader-chapter2-locked', 'reader-prefs', 'analytics', 'org-settings'] as const;

const analyticsId = '55300000-0000-4000-8000-000000000001';
const user = (roles: string[]) => ({ id: 'admin', organizationId: 'org', email: 'admin@example.invalid', firstName: 'Админ', lastName: 'Админов', roles, locale: 'ru', timezone: 'UTC', status: 'active' });

async function openLibrary(page: Page) {
  const items = [['Охрана труда', true, ['Новичок', 'Допуск']], ['Скрипты звонков', false, []], ['Пожарная безопасность', true, ['Допуск']]].map(([title, published, courses], index) => (
    { id: `l${index}`, title, folderId: null, published, courses: (courses as string[]).map((name, n) => ({ id: `c${index}${n}`, title: name })), createdBy: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' }));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: user(['admin']) });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/longreads') return route.fulfill({ json: { items, total: 3, page: 1, perPage: 50, counts: { all: 3, published: 2, draft: 1 } } });
    if (path === '/library-folders') return route.fulfill({ json: { rootItemCount: 3, itemCount: 3, folders: [] } });
    if (path === '/longreads/templates') return route.fulfill({ json: { builtIn: [], organization: [] } });
    return route.fulfill({ json: { items: [], total: 0, count: 0 } });
  });
  await page.goto('/admin/longreads');
  await expect(page.getByText('Охрана труда').first()).toBeVisible();
}

async function openAnalytics(page: Page) {
  const summary = { readers: 10, completed: 4, inProgress: 5, notStarted: 1, completionPercent: 40, averageProgress: 50, medianSecondsToFinish: 900 };
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: user(['admin']) });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === `/longreads/${analyticsId}/analytics`) return route.fulfill({ json: {
      longread: { id: analyticsId, title: 'Безопасная работа' }, place: 'all', places: [{ key: 'standalone', kind: 'standalone', title: null, ...summary }, { key: 'course-1', kind: 'course', title: 'Онбординг', ...summary }], summary,
      chapters: [{ anchor: 'a', title: 'Вводная глава', entered: 9, completed: 7, medianSeconds: 180 }], exercises: [{ assessmentId: 'q1', title: 'Проверка знаний', attempts: 8, people: 5, passed: 4, averagePercent: 76 }],
      readers: { total: 1, page: 1, perPage: 25, items: [{ userId: 'u1', name: 'Иванова Анна', department: 'Продажи', place: null, status: 'in_progress', percent: 40, chapter: 'a', startedAt: null, updatedAt: '2030-01-02T10:00:00.000Z', completedAt: null }] },
    } });
    return route.fulfill({ status: 404, json: { message: 'Unknown synthetic route' } });
  });
  await page.goto(`/admin/longreads/${analyticsId}/analytics`);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

const openers: Record<string, (page: Page) => Promise<void>> = {
  library: openLibrary,
  'editor-chapter1': (page) => longreadEditorServer().attach(page, { role: 'admin' }),
  'reader-chapter1': (page) => longreadReaderServer().attach(page, {}),
  analytics: openAnalytics,
};
// Panels of the app that stand for the panels of the mockup.
const panelSelectors: Record<string, Record<string, string>> = {
  library: { table: '.admin-table-wrap, table' },
  'editor-chapter1': { chapters: '.lr-chapter-nav', canvas: '.lr-canvas', props: '.lr-inspector' },
  'reader-chapter1': { toc: '.lr-reading-sidebar', page: '.lr-print-article' },
  analytics: { kpis: '[data-testid=longread-kpis], .lr-kpis', chart1: '[data-testid=longread-chart-1]', chart2: '[data-testid=longread-chart-2]' },
};

async function measure(page: Page, screen: string): Promise<Geometry> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate((selectors) => {
    const visible = (el: Element | null): el is Element => Boolean(el && el.getClientRects().length > 0);
    const wrap = document.querySelector('.admin-shell__inner') ?? document.querySelector('main') ?? document.body;
    const area = wrap.getBoundingClientRect();
    const share = (el: Element) => { const r = el.getBoundingClientRect(); return { x: +((r.left - area.left) / area.width).toFixed(3), w: +(r.width / area.width).toFixed(3) }; };
    const panels: Record<string, { x: number; w: number }> = {};
    for (const [name, selector] of Object.entries(selectors)) { const el = document.querySelector(selector); if (visible(el)) panels[name] = share(el); }
    const columns = [...wrap.querySelectorAll('th')].map((th) => { const copy = th.cloneNode(true) as HTMLElement; copy.querySelectorAll('.ui-visually-hidden').forEach((hidden) => hidden.remove()); return copy.textContent?.trim() ?? ''; }).filter(Boolean);
    let minFont = 99;
    const walker = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement; const text = (node.textContent ?? '').trim();
      if (!text || !el || !visible(el)) continue;
      const style = getComputedStyle(el);
      if (style.textTransform === 'uppercase' || el.closest('.chip, .badge, .ds-badge, [class*=badge]')) continue;
      minFont = Math.min(minFont, parseFloat(style.fontSize));
    }
    return { fill: +(area.width / innerWidth).toFixed(3), panels, minFont, ...(columns.length ? { columns } : {}) };
  }, panelSelectors[screen] ?? {});
}

type Rule = { name: string; check: (page: Page, screen: string, width: number) => Promise<void> };
const implementations: Rule[] = [
  { name: 'the page does not scroll sideways', check: async (page) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  } },
  { name: 'the panels stand where they stand in the mockup', check: async (page, screen, width) => {
    const app = await measure(page, screen);
    for (const [name, panel] of Object.entries(reference[`${screen}-${width}`]!.panels)) {
      expect(app.panels[name], `panel "${name}" is on the screen`).toBeDefined();
      expect(Math.abs(app.panels[name]!.x - panel.x), `panel "${name}" position`).toBeLessThanOrEqual(0.1);
      expect(Math.abs(app.panels[name]!.w - panel.w), `panel "${name}" width`).toBeLessThanOrEqual(0.1);
    }
  } },
  { name: 'the table has the columns of the mockup', check: async (page, screen, width) => {
    const expected = reference[`${screen}-${width}`]!.columns;
    if (expected) expect((await measure(page, screen)).columns).toEqual(expected);
  } },
  { name: 'no text is smaller than in the mockup', check: async (page, screen, width) => {
    expect((await measure(page, screen)).minFont).toBeGreaterThanOrEqual(reference[`${screen}-${width}`]!.minFont - 0.5);
  } },
];
const rules = config.rules.map((entry) => ({ ...implementations.find((rule) => rule.name === entry.name)!, ...entry }));

test('the reference of the mockup is in the repository', () => {
  expect(existsSync(`${referenceDir}longread-editor/mockup.html`), 'mockup.html').toBe(true);
  for (const screen of allScreens) for (const width of [1366, 1920]) {
    expect(existsSync(`${referenceDir}longread-editor/${screen}-${width}.png`), `${screen}-${width}.png`).toBe(true);
    expect(reference[`${screen}-${width}`], `geometry of ${screen}-${width}`).toBeDefined();
  }
  for (const entry of config.screens) for (const width of widths) expect(reference[`${entry.name}-${width}`], `geometry of ${entry.name}-${width}`).toBeDefined();
});

// PR 642: acceptance. Every one of the 27 screens has the reference and the picture of the app next to it (both widths): the pairs go
// into the pull request description. The pictures of the app are evidence, not a baseline: they are never compared pixel by pixel.
test('every screen has a pair: the reference and the picture of the app', () => {
  const appPictures = new Set(readdirSync(`${referenceDir}longread-editor/app/`));
  for (const screen of allScreens) for (const width of [1366, 1920]) expect(appPictures.has(`${screen}-${width}.png`), `app/${screen}-${width}.png`).toBe(true);
});

test('the rules were not weakened', () => {
  expect(config.rules.map((rule) => rule.name).sort(), 'longread-rules.json and the checks must list the same rules').toEqual(implementations.map((rule) => rule.name).sort());
  expect(config.screens.map((screen) => screen.name).sort(), 'every checked screen has an opener').toEqual(Object.keys(openers).sort());
  // Comparison with main (a rule or a screen removed or postponed, currentPr lowered): scripts/check-mockup-rules.mjs in CI.
});

const measured: Record<string, Geometry> = {};
for (const entry of config.screens) {
  for (const width of widths) {
    for (const rule of rules) {
      test(`${entry.name} at ${width}: ${rule.name}`, async ({ page }) => {
        test.skip(rule.fromPr > currentPr || entry.fromPr > currentPr, `switched on in PR ${Math.max(rule.fromPr, entry.fromPr)}`);
        await page.setViewportSize({ width, height: 900 });
        await openers[entry.name]!(page);
        await expect(page.getByRole('main').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await rule.check(page, entry.name, width);
      });
    }
    if (process.env.LONGREAD_MEASURE) {
      test(`measure ${entry.name} at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openers[entry.name]!(page);
        measured[`${entry.name}-${width}`] = await measure(page, entry.name);
        mkdirSync(`${referenceDir}../../../../test-results`, { recursive: true });
        writeFileSync(`${referenceDir}../../../../test-results/longread-app-layout-${entry.name}-${width}.json`, `${JSON.stringify(measured[`${entry.name}-${width}`], null, 2)}\n`);
      });
    }
  }
}
