import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 626: "check against the mockup". The rules come from the artifact "Редактор тестов ЛМС"
// (reference screenshots in apps/e2e/mockup-reference/assessment-editor/). A rule listed with a
// later PR is skipped now and switched on by that PR: when its tab is finished the rule starts
// failing CI until the screen matches the mockup. Raise `currentPr` together with the screen work.
const currentPr = 626;
const tabs = ['main', 'screens', 'questions', 'settings', 'feedback', 'preview', 'usage'] as const;
const widths = [1366, 1920] as const;
const referenceDir = fileURLToPath(new URL('../mockup-reference/assessment-editor/', import.meta.url));

type Rule = { name: string; fromPr: number; check: (page: Page, width: number) => Promise<void> };

const rules: Rule[] = [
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
];

test('the reference screenshots of the mockup are in the repository', () => {
  for (const tab of tabs) for (const width of widths) expect(existsSync(`${referenceDir}${tab}-${width}.png`), `${tab}-${width}.png`).toBe(true);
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
        await page.evaluate(() => document.fonts.ready);
        await rule.check(page, width);
      });
    }
  }
}
