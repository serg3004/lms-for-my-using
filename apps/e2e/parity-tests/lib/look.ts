import type { BrowserContext, Page } from '@playwright/test';
import { knownDistance, settle, type Result } from './baseline.js';
import { appliedTheme, applyTheme, areasOf, followSystem, measure, pageBackground, pictureDistance } from './page.js';
import { layout, layoutSize, modes, snapshotOf, type Mode, type RefScreen } from './reference.js';

// Check 2, appearance. For a page (or a window) that is open: no sideways scroll, the theme is applied, text not smaller than in the reference,
// contrast not worse (light), and the picture is compared with the picture of the reference (a coarse grid of 16 px squares; tolerance 3 %, 5 % for charts).
const charts = new Set(['dashboard', 'bi', 'analytics', 'reports', 'geomap', 'results', 'portal']);
const tolerance = (screen: RefScreen) => (charts.has(screen.id) ? 0.05 : 0.03);
// The curves of the reference are random numbers made by the mockup (about 50 completions a day for 48 people, 128 certificates in a month out of 42),
// which no data of this size can give, so the squares of such a chart are not counted; the frame, the axes' place and everything else around it still are.
const syntheticAreas: Record<string, string[]> = { dashboard: ['.hd-chart__svg'] };

async function lookAt(page: Page, grid: Page, screen: RefScreen, size: number, mode: Exclude<Mode, 'auto'>): Promise<Result & { where?: string }> {
  await applyTheme(page, mode);
  const gaps: string[] = [];
  if ((await appliedTheme(page)) !== mode) gaps.push('тема не применилась');
  const now = await measure(page);
  const reference = layout[screen.id]?.[layoutSize(size)];
  if (now.overflowX) gaps.push('горизонтальная прокрутка');
  if (reference && now.minFont > 0 && now.minFont < reference.minFont - 0.5) gaps.push('шрифт мельче, чем в эталоне');
  if (reference && mode === 'light' && now.lowContrast > reference.lowContrast) gaps.push('контраст хуже, чем в эталоне');
  const file = snapshotOf(screen, size, mode);
  if (!file) return { gaps };
  await page.evaluate(() => document.fonts.ready);
  const leftOut = await areasOf(page, syntheticAreas[screen.id] ?? []);
  const { distance, where } = await pictureDistance(grid, file, await page.screenshot({ animations: 'disabled', caret: 'hide' }), leftOut);
  if (distance > tolerance(screen)) gaps.push('картинка расходится с эталоном');

  return { gaps, distance, where };
}

/** All four theme modes of the open page: light, dark, «Для слабовидящих» and «Как на компьютере» (the page has to follow the theme of the computer). */
export async function lookAtAllModes(page: Page, context: BrowserContext, screen: RefScreen, size: number, prefix: string) {
  const grid = await context.newPage();
  await grid.goto('about:blank');
  const background: Record<string, string> = {};
  for (const mode of modes.filter((item): item is Exclude<Mode, 'auto'> => item !== 'auto')) {
    const { where, ...found } = await lookAt(page, grid, screen, size, mode);
    // A run on another machine (CI) has no picture to look at: when a picture is clearly worse than the list says, the strips (top:squares) and the first words of the page tell what moved.
    if (found.distance !== undefined && where !== undefined && found.distance > knownDistance(`${prefix}/${size}/${mode}`) + 0.03) {
      console.log(`[картинка] ${screen.id} ${size} ${mode}: ${found.distance}; полосы ${where}; текст: ${(await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 260)}`);
      const shot = await page.screenshot({ type: 'jpeg', quality: 45, animations: 'disabled', caret: 'hide' });
      console.log(`[снимок] ${screen.id} ${size} ${mode}: ${shot.toString('base64')}`);
    }
    settle(`${prefix}/${size}/${mode}`, found);
    background[mode] = await pageBackground(page);
  }
  const gaps: string[] = [];
  for (const scheme of ['dark', 'light'] as const) {
    await followSystem(page, scheme);
    if ((await appliedTheme(page)) !== scheme || (await pageBackground(page)) !== background[scheme]) gaps.push(`не следует за компьютером (${scheme})`);
  }
  settle(`${prefix}/${size}/auto`, { gaps });
  await grid.close();
}

export function allModesMissing(prefix: string, size: number, reason: string) {
  for (const mode of modes) settle(`${prefix}/${size}/${mode}`, { gaps: [reason] });
}
