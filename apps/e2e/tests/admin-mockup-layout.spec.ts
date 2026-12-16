import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

// "Check against the mockup" (PR 644). Reference = artifact «Управление обучением» v39, files in apps/e2e/mockup-reference/admin-app/.
// The reference is measured by numbers, not pixel by pixel. App screens are compared from the PR that rebuilds them (stage 27):
// until then a screen is listed with a status and skipped. scripts/check-mockup-rules.mjs fails CI when a rule or a screen is removed or postponed.
const dir = fileURLToPath(new URL('../mockup-reference/admin-app/', import.meta.url));
const rulesFile = fileURLToPath(new URL('../mockup-reference/admin-rules.json', import.meta.url));
type Screen = { id: string; kind: string; snapshots: string[]; parts?: string[]; appRoute: string | null; appStatus: string };
const rules = JSON.parse(readFileSync(rulesFile, 'utf8')) as { currentPr: number; rules: { name: string; fromPr: number }[]; screens: { name: string; fromPr: number; appFromPr: number | null }[] };
const catalog = JSON.parse(readFileSync(`${dir}screens.json`, 'utf8')) as { version: number; fixedTime: string; screens: Screen[] };
const layout = JSON.parse(readFileSync(`${dir}layout.json`, 'utf8')) as Record<string, Record<string, { overflowX: boolean; minFont: number }>>;
const measureSource = readFileSync(`${dir}measure.js`, 'utf8');
const on = (name: string) => (rules.rules.find((rule) => rule.name === name)?.fromPr ?? 999) <= rules.currentPr;
const mockupUrl = pathToFileURL(`${dir}mockup.html`).href;
const seed = `(() => { let s = 20261215; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const st = document.createElement('style'); st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st)); })();`;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test('every screen has its snapshots and parts (valid PNG)', () => {
  test.skip(!on('снимки и части на месте'));
  expect(catalog.screens.length).toBeGreaterThanOrEqual(110);
  for (const screen of catalog.screens) {
    expect(screen.snapshots.length, `${screen.id}: snapshots`).toBeGreaterThanOrEqual(2);
    for (const file of [...screen.snapshots, ...(screen.parts ?? [])]) {
      expect(existsSync(dir + file), `${screen.id}: ${file}`).toBe(true);
      expect(readFileSync(dir + file).subarray(0, 4).equals(pngSignature), `${file} is a PNG`).toBe(true);
    }
  }
});

test('every state inside a page (tabs, menus, drawers) has its snapshot', () => {
  test.skip(!on('снимки и части на месте'));
  const states = JSON.parse(readFileSync(`${dir}states.json`, 'utf8')) as Record<string, { kind: string; label: string; file: string }[]>;
  expect(Object.keys(states).sort()).toEqual(catalog.screens.filter((screen) => screen.kind === 'view').map((screen) => screen.id).sort());
  const files = Object.values(states).flat();
  expect(files.length).toBeGreaterThanOrEqual(250);
  for (const state of files) {
    expect(existsSync(dir + state.file), state.file).toBe(true);
    expect(readFileSync(dir + state.file).subarray(0, 4).equals(pngSignature), `${state.file} is a PNG`).toBe(true);
  }
});

test('every screen has a row in API_GAPS.md and PERMISSIONS.md, every entity a status in DATA_MODEL.md', () => {
  test.skip(!on('у каждого экрана есть пара или статус'));
  const gaps = readFileSync(`${dir}API_GAPS.md`, 'utf8');
  const permissions = readFileSync(`${dir}PERMISSIONS.md`, 'utf8');
  for (const screen of catalog.screens) {
    expect(gaps, `API_GAPS.md: ${screen.id}`).toContain(`| \`${screen.id}\` |`);
    expect(permissions, `PERMISSIONS.md: ${screen.id}`).toContain(`| \`${screen.id}\` |`);
  }
  const model = readFileSync(`${dir}DATA_MODEL.md`, 'utf8');
  const rows = model.split('\n').filter((line) => /^\| .+ \| .+ \| .+ \| (есть|частично|нет)/.test(line));
  expect(rows.length).toBeGreaterThanOrEqual(40);
  for (const name of ['SCENARIOS.md', 'STAGE27_ORDER.md', 'EVENTS.md', 'SPACES.md']) expect(existsSync(dir + name), name).toBe(true);
});

test('rules list every screen of the catalogue and the catalogue matches the mockup', async ({ page }) => {
  test.skip(!on('список экранов равен списку эталона'));
  expect(rules.screens.map((screen) => screen.name).sort()).toEqual(catalog.screens.map((screen) => screen.id).sort());
  await page.addInitScript(seed);
  await page.goto(mockupUrl);
  await page.waitForFunction(() => typeof (0, eval)('VIEWS') !== 'undefined');
  const views = await page.evaluate(() => Object.keys((0, eval)('VIEWS')));
  const dialogs = await page.evaluate(() => Object.keys((0, eval)('DLGS')));
  expect(catalog.screens.filter((screen) => screen.kind === 'view').map((screen) => screen.id).sort()).toEqual([...views].sort());
  for (const screen of catalog.screens.filter((item) => item.kind === 'dialog')) expect(dialogs, screen.id).toContain(screen.id.replace(/^dlg-/, ''));
});

for (const width of [390, 1366, 1920]) {
  test(`reference measured at ${width}px matches layout.json (no horizontal scroll, text not smaller)`, async ({ browser }) => {
    test.skip(!on('нет горизонтальной прокрутки'));
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await context.addInitScript(seed);
    await page.clock.setFixedTime(new Date(catalog.fixedTime));
    await page.goto(mockupUrl);
    await page.waitForFunction(() => typeof (0, eval)('render') === 'function');
    const key = String(width === 390 ? 360 : width);
    for (const id of ['dashboard', 'courses', 'users', 'assignments', 'results']) {
      await page.evaluate((view) => { const w = window as unknown as { P: { nav: string; acct: string; portal: string }; render: () => void }; (0, eval)('P.acct="u1";P.portal="owner"'); (0, eval)(`P.nav=${JSON.stringify(view)}`); w.render(); }, id);
      await page.waitForTimeout(150);
      const now = (await page.evaluate(`(${measureSource})()`)) as { overflowX: boolean; minFont: number };
      expect(now.overflowX, `${id} @${width}: horizontal scroll`).toBe(false);
      const before = layout[id]?.[key];
      if (before && on('текст не мельче эталона')) expect(now.minFont, `${id} @${width}: smallest text`).toBeGreaterThanOrEqual(before.minFont - 0.5);
    }
    await context.close();
  });
}

test('every screen has an app pair or a status; app screens are compared only from their PR', () => {
  test.skip(!on('у каждого экрана есть пара или статус'));
  for (const screen of catalog.screens) {
    const entry = rules.screens.find((item) => item.name === screen.id);
    expect(entry, screen.id).toBeTruthy();
    if (entry?.appFromPr == null) expect(screen.appStatus, `${screen.id}: status of the pair`).toMatch(/ожидает|нет экрана/);
    else expect(entry.appFromPr).toBeLessThanOrEqual(rules.currentPr + 100);
  }
});

test('helper, click effects and sound packs match EFFECTS.md', () => {
  test.skip(!on('эффекты и помощник описаны'));
  const text = readFileSync(`${dir}EFFECTS.md`, 'utf8');
  const source = readFileSync(`${dir}mockup.html`, 'utf8');
  // MASCOTS, CFX and PACKS live inside a closure of the mockup, so they are read from its source.
  const block = (name: string) => new RegExp(`const ${name}=([\\s\\S]*?)\\n(?=const |function |\\}\\)\\(\\);)`).exec(source)?.[1] ?? '';
  const mascots = [...block('MASCOTS').matchAll(/\w+:\['([^']+)'/g)].map((match) => match[1] as string);
  const effects = [...block('CFX').matchAll(/\['(\w+)','([^']+)'/g)].filter((match) => match[1] !== 'none').map((match) => match[2] as string);
  const packs = [...block('PACKS').matchAll(/^\s{0,4}(\w+):\{n:'([^']+)'/gm)].map((match) => match[2] as string);
  expect(mascots).toHaveLength(6);
  expect(effects).toHaveLength(7);
  expect(packs.length).toBeGreaterThanOrEqual(5);
  for (const name of [...mascots, ...effects, ...packs]) expect(text.toLowerCase(), name).toContain(name.toLowerCase());
});
