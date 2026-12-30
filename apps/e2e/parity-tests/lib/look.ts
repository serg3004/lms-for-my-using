import type { BrowserContext, Page } from '@playwright/test';
import { knownDistance, settle, type Result } from './baseline.js';
import { appliedTheme, applyTheme, areasOf, aroundWindow, followSystem, measure, pageBackground, pictureDistance } from './page.js';
import { layout, layoutSize, modes, snapshotOf, type Mode, type RefScreen } from './reference.js';

// Check 2, appearance. For a page (or a window) that is open: no sideways scroll, the theme is applied, text not smaller than in the reference,
// contrast not worse (light), and the picture is compared with the picture of the reference (a coarse grid of 16 px squares; tolerance 3 %, 5 % for charts).
const charts = new Set(['dashboard', 'bi', 'analytics', 'reports', 'geomap', 'results', 'portal']);
const tolerance = (screen: RefScreen) => (charts.has(screen.id) ? 0.05 : 0.03);
// The curves of the reference are random numbers made by the mockup (about 50 completions a day for 48 people, 128 certificates in a month out of 42),
// which no data of this size can give, so the squares of such a chart are not counted; the frame, the axes' place and everything else around it still are.
// The QR code of the reference badge is random squares too (a real code exists only after the badge is issued), so it is not counted either,
// and neither are the codes of the workplaces (the reference draws random squares, the app the real address of each place).
// «Моя команда» of the reference is cut to the first 24 people of the mockup's list; the app shows the whole team, so the rows are not counted.
// The text of the export window is the people of the database (who is there depends on what ran before), so it is not counted.
// «Перенос сотрудников» lists people in the order of the mockup's invented list, the app by surname, so the rows are not counted.
// «Что нового» lists CHANGELOG.md, which every change of the product grows, so the lines of the list are not counted.
// The journal of the app holds what really happened while the run was going (sign-ins, opened maps), so its rows are not counted.
// The colour of a person's circle follows their id, which the reference and the app make differently; in the account window the circles are large enough to count,
// and in the windows of «Назначения» (28.5) there is little else in the window, so their circles count too.
const syntheticAreas: Record<string, string[]> = { whatsnew: ['.wn-list'], dashboard: ['.hd-chart__svg'], analytics: ['.an-line'], results: ['.hd-chart__svg'], badge: ['.badge-preview__qr'], wqr: ['.wp-qr'], 'dlg-wprint': ['.wp-qr'], team: ['.tw tbody'], 'dlg-acct': ['.ds-avatar'], 'dlg-assign': ['.ds-avatar'], 'dlg-due': ['.ds-avatar'], 'dlg-progress': ['.ds-avatar'], 'dlg-rvw': ['.rv-av'], 'dlg-csv': ['.import-t'], 'dlg-xfer': ['dialog[open] .og-list'], audit: ['.au-table tbody'], sec: ['.sec-journal tbody'] };
// The app keeps its high-contrast theme's solid avatars (white letters at the strongest contrast); the reference keeps the colours there.
const highContrastAreas: Record<string, string[]> = { assignments: ['.ds-avatar'], review: ['.rv-av'], users: ['.ds-avatar'], badge: ['.badge-preview .ds-avatar'], ucard: ['.person-banner .ds-avatar'] };

async function lookAt(page: Page, grid: Page, screen: RefScreen, size: number, mode: Exclude<Mode, 'auto'>): Promise<Result & { where?: string; shot?: Buffer }> {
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
  const leftOut = [...(await areasOf(page, [...(syntheticAreas[screen.id] ?? []), ...(mode === 'contrast' ? (highContrastAreas[screen.id] ?? []) : [])])), ...(screen.kind === 'dialog' ? await aroundWindow(page) : [])];
  // The pictures of the reference are taken without a pointer over the page.
  await page.mouse.move(0, 0);
  const shot = await page.screenshot({ animations: 'disabled', caret: 'hide' });
  const { distance, where } = await pictureDistance(grid, file, shot, leftOut);
  if (distance > tolerance(screen)) gaps.push('картинка расходится с эталоном');

  return { gaps, distance, where, shot };
}

/** A small copy of a picture for the log: a run on another machine (CI) leaves nothing else to look at. */
const smallPicture = (grid: Page, picture: Buffer) =>
  grid.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 683;
    canvas.height = Math.round((image.height * canvas.width) / image.width);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);

    return canvas.toDataURL('image/jpeg', 0.6);
  }, picture.toString('base64'));

/** All four theme modes of the open page: light, dark, «Для слабовидящих» and «Как на компьютере» (the page has to follow the theme of the computer). */
export async function lookAtAllModes(page: Page, context: BrowserContext, screen: RefScreen, size: number, prefix: string) {
  const grid = await context.newPage();
  await grid.goto('about:blank');
  const background: Record<string, string> = {};
  for (const mode of modes.filter((item): item is Exclude<Mode, 'auto'> => item !== 'auto')) {
    const { where, shot, ...found } = await lookAt(page, grid, screen, size, mode);
    // A run on another machine (CI) has no picture to look at: when a picture is clearly worse than the list says, the strips (top:squares) and the first words of the page tell what moved.
    const known = knownDistance(`${prefix}/${size}/${mode}`);
    if (found.distance !== undefined && where !== undefined && (found.distance > known + 0.03 || (found.distance > tolerance(screen) && known <= tolerance(screen)))) {
      const seen = await page.evaluate(() => {
        const box = document.querySelector('[role=dialog], dialog[open]')?.getBoundingClientRect();
        const fonts = [...document.fonts].filter((face) => face.family.includes('Manrope')).map((face) => face.status);
        return `шрифт: ${fonts.join(',')}; окно: ${box ? `${Math.round(box.width)}×${Math.round(box.height)}` : 'нет'}; текст: ${document.body.innerText.replace(/\s+/g, ' ').slice(0, 260)}`;
      });
      console.log(`[картинка] ${screen.id} ${size} ${mode}: ${found.distance}; полосы ${where}; ${seen}`);
      if (mode === 'light' && shot) console.log(`[снимок] ${screen.id} ${size}: ${await smallPicture(grid, shot)}`);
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
