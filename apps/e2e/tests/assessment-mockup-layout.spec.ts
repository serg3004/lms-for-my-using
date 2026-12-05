import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 626: "check against the mockup". The rules come from the artifact "Редактор тестов ЛМС"
// (reference screenshots in apps/e2e/mockup-reference/assessment-editor/). A rule listed with a
// later PR is skipped now and switched on by that PR: when its tab is finished the rule starts
// failing CI until the screen matches the mockup. Raise `currentPr` together with the screen work.
const rulesFile = fileURLToPath(new URL('../mockup-reference/rules.json', import.meta.url));
type RuleList = { currentPr: number; rules: { name: string; fromPr: number }[] };
const config = JSON.parse(readFileSync(rulesFile, 'utf8')) as RuleList;
const currentPr = config.currentPr;
const tabs = ['main', 'screens', 'questions', 'settings', 'feedback', 'preview', 'usage'] as const;
const widths = [1366, 1920] as const;
const referenceDir = fileURLToPath(new URL('../mockup-reference/assessment-editor/', import.meta.url));

type Rule = { name: string; fromPr: number; check: (page: Page, width: number) => Promise<void> };

const implementations: Rule[] = [
  {
    name: 'the page does not scroll sideways',
    fromPr: 626,
    check: async (page) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    },
  },
  {
    name: 'all text is at least 14 px',
    fromPr: 629,
    check: async (page) => {
      const small = await page.evaluate(() => {
        const found: string[] = [];
        const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = (node.textContent ?? '').trim();
          const element = node.parentElement!;
          if (!text || !element.getClientRects().length || getComputedStyle(element).visibility === 'hidden') continue;
          if (parseFloat(getComputedStyle(element).fontSize) < 14) found.push(text.slice(0, 40));
        }
        return found;
      });
      expect(small).toEqual([]);
    },
  },
  {
    name: 'the content uses the width of the page',
    fromPr: 629,
    check: async (page, width) => {
      const filled = await page.evaluate(() => {
        const main = document.querySelector('main')!.getBoundingClientRect();
        const right = Math.max(...[...document.querySelectorAll('main section, main form, main article')].map((element) => element.getBoundingClientRect().right));
        return (right - main.left) / main.width;
      });
      expect(filled, `width ${width}`).toBeGreaterThan(0.9);
    },
  },
  {
    name: 'the cards stand side by side',
    fromPr: 629,
    check: async (page, width) => {
      const perRow = await page.evaluate(() => {
        const tops = [...document.querySelectorAll('main section')].map((element) => Math.round(element.getBoundingClientRect().top));
        const counts = new Map<number, number>();
        for (const top of tops) counts.set(top, (counts.get(top) ?? 0) + 1);
        return Math.max(0, ...counts.values());
      });
      expect(perRow, `width ${width}`).toBeGreaterThanOrEqual(width >= 1920 ? 3 : 2);
    },
  },
  {
    name: 'the text contrast is at least AA',
    fromPr: 629,
    check: async (page) => {
      const weak = await page.evaluate(() => {
        const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
        const luminance = ([r, g, b]: number[]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        const background = (element: Element | null): number[] => {
          for (let node = element; node; node = node.parentElement) {
            const [r, g, b, a = 1] = channels(getComputedStyle(node).backgroundColor);
            if (a > 0.9) return [r, g, b];
          }
          return [255, 255, 255];
        };
        const found: string[] = [];
        const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = (node.textContent ?? '').trim();
          const element = node.parentElement!;
          if (!text || !element.getClientRects().length) continue;
          const [r, g, b] = channels(getComputedStyle(element).color);
          const a = luminance([r, g, b]);
          const c = luminance(background(element));
          const ratio = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
          const size = parseFloat(getComputedStyle(element).fontSize);
          const bold = Number(getComputedStyle(element).fontWeight) >= 700;
          if (ratio < (size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5)) found.push(`${text.slice(0, 30)} ${ratio.toFixed(1)}`);
        }
        return found;
      });
      expect(weak).toEqual([]);
    },
  },
];

const rules: Rule[] = config.rules.map((entry) => ({ ...implementations.find((rule) => rule.name === entry.name)!, ...entry }));

test('the reference screenshots of the mockup are in the repository', () => {
  for (const tab of tabs) for (const width of widths) expect(existsSync(`${referenceDir}${tab}-${width}.png`), `${tab}-${width}.png`).toBe(true);
});

test('the rules were not weakened', () => {
  expect(config.rules.map((rule) => rule.name).sort(), 'rules.json and the checks must list the same rules').toEqual(implementations.map((rule) => rule.name).sort());
  let base: RuleList | null = null;
  try {
    base = JSON.parse(execFileSync('git', ['show', 'origin/main:apps/e2e/mockup-reference/rules.json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) as RuleList;
  } catch { /* no main branch to compare with (local run) */ }
  if (!base) return;
  expect(config.currentPr, 'currentPr went down').toBeGreaterThanOrEqual(base.currentPr);
  for (const before of base.rules) {
    const now = config.rules.find((rule) => rule.name === before.name);
    expect(now, `rule removed: ${before.name}`).toBeDefined();
    expect(now!.fromPr, `rule postponed: ${before.name}`).toBeLessThanOrEqual(before.fromPr);
  }
});

for (const width of widths) {
  for (const tab of tabs) {
    for (const rule of rules) {
      test(`${tab} at ${width}: ${rule.name}`, async ({ page }) => {
        test.skip(rule.fromPr > currentPr, `switched on in PR ${rule.fromPr}`);
        await page.setViewportSize({ width, height: 900 });
        await openTypedAssessment(page, { role: 'admin' });
        await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=${tab}`);
        await expect(page.getByRole('main')).toBeVisible();
        await page.waitForFunction(() => document.querySelector('main') !== null);
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        await rule.check(page, width);
      });
    }
  }
}
