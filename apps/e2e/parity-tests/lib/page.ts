import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { catalog, measureSource, type Mode, type OpenerStep } from './reference.js';

export const viewportOf = (size: number) => ({ width: size, height: size === 1920 ? 1080 : size === 390 ? 844 : 900 });
const guarded = new WeakSet<Page>();
const calm = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

/** Opens a page of the app the way the reference was shot: fixed clock, no animation, nothing still loading. */
export async function openApp(page: Page, route: string) {
  await page.clock.setFixedTime(new Date(catalog.fixedTime));
  if (!guarded.has(page)) {
    guarded.add(page);
    page.on('dialog', (dialog) => void dialog.dismiss());
  }
  await load(page, route);
  // A screen drawn in a stand-in font is not the screen: when the font of the app did not arrive, the page is loaded once more.
  if (!(await ownFontArrived(page))) await load(page, route);
}

const ownFontArrived = (page: Page) =>
  page.evaluate(() => document.fonts.load('16px "Manrope Variable"', 'AaЖжӘқ').then((faces) => faces.length > 0, () => false));

async function load(page: Page, route: string) {
  await page.goto(route);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.addStyleTag({ content: calm });
  await page.locator('main').first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => undefined);
  // The page is ready when it shows a 403 or 404 page, or a main part that is no longer a loading placeholder (twice in a row: a placeholder can give way to another).
  await page
    .waitForFunction(() => {
      const done = Boolean(document.querySelector('.forbidden-page, .not-found-page')) || (Boolean(document.querySelector('main')) && !document.querySelector('[aria-busy="true"], .ui-state--loading'));
      const w = window as unknown as { __parityReady?: number };
      w.__parityReady = done ? (w.__parityReady ?? 0) + 1 : 0;
      return w.__parityReady >= 2;
    }, undefined, { timeout: 10_000, polling: 200 })
    .catch(() => undefined);
  await page.waitForTimeout(350);
}

/** Text of a part of the page: what a person reads plus the names behind icons, hints, placeholders and options. */
function pageText(page: Page, scope: string): Promise<string> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector) ?? document.body;
    const parts: string[] = [(root as HTMLElement).innerText];
    root.querySelectorAll('[aria-label],[title],[placeholder],[alt]').forEach((element) => {
      for (const name of ['aria-label', 'title', 'placeholder', 'alt']) parts.push(element.getAttribute(name) ?? '');
    });
    root.querySelectorAll('option,th,[role=tab],[role=columnheader]').forEach((element) => parts.push(element.textContent ?? ''));
    return parts.join('\n');
  }, scope);
}

export const mainText = (page: Page) => pageText(page, 'main, [role=main]');
export const dialogText = (page: Page) => pageText(page, '[role=dialog], dialog[open]');

/** The state of a route: found, not found (404 page) or forbidden (403 page). */
export function routeState(page: Page): Promise<'ok' | 'notFound' | 'forbidden'> {
  return page.evaluate(() => (document.querySelector('.not-found-page') ? 'notFound' : document.querySelector('.forbidden-page') ? 'forbidden' : 'ok'));
}

/** Clicks the first visible button, link or menu item whose name is (or starts with) the text. Looks inside an open window or menu first. */
export async function clickLabel(page: Page, step: OpenerStep): Promise<boolean> {
  if (typeof step !== 'string') {
    await page.keyboard.press(step.key);
    await page.waitForTimeout(150);
    return true;
  }
  const found = await page.evaluate((text) => {
    // A folder card of the app is named «Открыть папку: X», of the reference just «X».
    const norm = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase().replace(/[….]+$/, '').replace(/^открыть папку: /, '');
    const scope = document.querySelector('[role=dialog], dialog[open]') ?? document.querySelector('[role=menu]') ?? document;
    const sized = (element: Element) => { const rect = element.getBoundingClientRect(); return rect.width > 1 && rect.height > 1; };
    // A control of a closed side drawer has a size but stands off the screen, so a control on the screen wins; one that only has to be
    // scrolled to (a row of a wide table on a phone) is taken when there is no other.
    const onScreen = (element: Element) => { const rect = element.getBoundingClientRect(); return rect.right > 0 && rect.left < window.innerWidth; };
    const all = [...scope.querySelectorAll('button,a,[role=button],[role=menuitem],[role=tab],[role=option],summary')].filter(sized);
    const label = (element: Element) => norm(element.getAttribute('aria-label') ?? (element as HTMLElement).innerText ?? '');
    const wanted = norm(text);
    const pick = (items: Element[]) => items.find((item) => label(item) === wanted) ?? items.find((item) => label(item).startsWith(wanted));
    const element = pick(all.filter(onScreen)) ?? pick(all);
    document.querySelectorAll('[data-parity-hit]').forEach((old) => old.removeAttribute('data-parity-hit'));
    element?.setAttribute('data-parity-hit', '1');
    return Boolean(element);
  }, step);
  if (!found) return false;
  await page.locator('[data-parity-hit]').first().click({ timeout: 4000 }).catch(() => undefined);
  await page.waitForTimeout(250);
  return true;
}

export const measure = (page: Page) =>
  page.evaluate(`(${measureSource})()`) as Promise<{ overflowX: boolean; minFont: number; lowContrast: number }>;

/** Sets a chosen theme on the page the way the theme menu does (the attribute the styles read). */
export async function applyTheme(page: Page, mode: Exclude<Mode, 'auto'>) {
  await page.evaluate((chosen) => {
    document.documentElement.setAttribute('data-theme', chosen);
    // The button of the theme menu shows the chosen theme, as it does when the person picks one.
    localStorage.setItem('lms.themeMode', chosen);
    window.dispatchEvent(new Event('lms-theme-mode'));
  }, mode);
  await page.waitForTimeout(100);
}

/** «Как на компьютере»: the person's choice is "system", then the computer switches its own theme and the page has to follow. */
export async function followSystem(page: Page, scheme: 'light' | 'dark') {
  await page.evaluate(() => {
    localStorage.setItem('lms.themeMode', 'system');
    window.dispatchEvent(new Event('lms-theme-mode'));
  });
  // The picture check keeps a second page open; a page in the background hears of the change of the computer's theme late.
  await page.bringToFront();
  await page.emulateMedia({ colorScheme: scheme });
  // The page answers the change of the computer's theme within a moment; a page that never follows is the finding, so the wait is short and its end is not an error.
  await page.waitForFunction((wanted) => document.documentElement.getAttribute('data-theme') === wanted, scheme, { timeout: 1500 }).catch(() => undefined);
  await page.waitForTimeout(150);
}

export const appliedTheme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-theme') ?? '');
export const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

export type Area = { x: number; y: number; width: number; height: number };

/** Boxes (in screen pixels) of the parts of the page that the picture check leaves out, see `syntheticAreas` in look.ts. */
export function areasOf(page: Page, selectors: string[]): Promise<Area[]> {
  return page.evaluate((list) => list.flatMap((selector) => [...document.querySelectorAll(selector)].map((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  })), selectors);
}

/**
 * The page around an open window: four boxes that cover the screen except the window (a few pixels around it stay, for the shadow).
 * The reference pictures of the windows were all taken over the dashboard, so what is blurred behind a window says nothing about the window itself.
 */
export function aroundWindow(page: Page): Promise<Area[]> {
  return page.evaluate(() => {
    const element = [...document.querySelectorAll('[role=dialog], dialog[open]')].find((item) => item.getBoundingClientRect().width > 1);
    if (!element) return [];
    const box = element.getBoundingClientRect();
    const [width, height] = [window.innerWidth, window.innerHeight];
    const pad = 6;
    const [left, top, right, bottom] = [Math.max(0, box.x - pad), Math.max(0, box.y - pad), Math.min(width, box.right + pad), Math.min(height, box.bottom + pad)];
    return [
      { x: 0, y: 0, width, height: top },
      { x: 0, y: bottom, width, height: height - bottom },
      { x: 0, y: top, width: left, height: bottom - top },
      { x: right, y: top, width: width - right, height: bottom - top },
    ];
  });
}

/** Share of 16 px squares whose brightness differs between the reference picture and the app picture (0 = same, 1 = nothing in common). Squares that touch a left-out area are not counted. */
export async function pictureDistance(gridPage: Page, referenceFile: string, appPicture: Buffer, leftOut: Area[] = []): Promise<{ distance: number; where: string }> {
  const reference = readFileSync(referenceFile).toString('base64');

  return gridPage.evaluate(async ([a, b, skip]) => {
    const load = (data: string) => new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = `data:image/png;base64,${data}`;
    });
    const cells = (image: HTMLImageElement, width: number, height: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.fillStyle = '#808080';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, width, height).data;
      const out: number[] = [];
      for (let y = 0; y < height; y += 16) {
        for (let x = 0; x < width; x += 16) {
          let sum = 0;
          let count = 0;
          for (let j = y; j < Math.min(y + 16, height); j += 2) {
            for (let i = x; i < Math.min(x + 16, width); i += 2) { const p = (j * width + i) * 4; sum += 0.2126 * data[p]! + 0.7152 * data[p + 1]! + 0.0722 * data[p + 2]!; count += 1; }
          }
          out.push(sum / count / 255);
        }
      }
      return out;
    };
    const [one, two] = await Promise.all([load(a!), load(b!)]);
    const width = Math.max(one.width, two.width);
    const height = Math.max(one.height, two.height);
    const first = cells(one, width, height);
    const second = cells(two, width, height);
    const columns = Math.ceil(width / 16);
    const counted = first.map((_, index) => {
      const x = (index % columns) * 16;
      const y = Math.floor(index / columns) * 16;
      return !skip.some((box) => x < box.x + box.width && x + 16 > box.x && y < box.y + box.height && y + 16 > box.y);
    });
    const total = counted.filter(Boolean).length;
    const different = first.map((value, index) => counted[index] && Math.abs(value - second[index]!) > 0.06);
    const differing = different.filter(Boolean).length;
    // Where the squares differ: strips of 64 px from the top with the number of differing squares in each (a failing run on another machine says what moved).
    const strips: string[] = [];
    different.forEach((flag, index) => { if (flag) { const strip = Math.floor(index / columns / 4) * 64; const last = strips[strips.length - 1]; if (last?.startsWith(`${strip}:`)) strips[strips.length - 1] = `${strip}:${Number(last.split(':')[1]) + 1}`; else strips.push(`${strip}:1`); } });

    return { distance: Math.round((differing / total) * 1000) / 1000, where: strips.join(' ') };
  }, [reference, appPicture.toString('base64'), leftOut] as const);
}
