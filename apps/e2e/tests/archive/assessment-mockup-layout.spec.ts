import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../../fixtures/assessment-typed-compat.js';

// "Check against the mockup" for the test editor. The rules and the reference come from the artifact "Редактор тестов ЛМС":
// reference screenshots and the layout of the cards are in apps/e2e/mockup-reference/archive/ (archived in PR 643, not run). A rule listed with a later PR is skipped
// until that PR; scripts/check-mockup-rules.mjs fails CI when a rule is removed, postponed or `currentPr` goes down.
// The layout is compared by numbers (columns, position and width of the cards), not pixel by pixel: the content of the test and
// the shell with its side menu differ from the mockup, so a screenshot would never match, and a number does not drift with fonts.
const referenceDir = fileURLToPath(new URL('../../mockup-reference/archive/', import.meta.url));
type RuleList = { currentPr: number; rules: { name: string; fromPr: number }[] };
type Reference = Record<string, { columns: number; fill: number; firstRow: { x: number; w: number }[] }>;
const config = JSON.parse(readFileSync(`${referenceDir}rules.json`, 'utf8')) as RuleList;
const reference = JSON.parse(readFileSync(`${referenceDir}layout.json`, 'utf8')) as Reference;
const currentPr = config.currentPr;
const tabs = ['main', 'screens', 'questions', 'settings', 'feedback', 'preview', 'usage'] as const;
const widths = [1366, 1920] as const;

type Rule = { name: string; check: (page: Page, key: string) => Promise<void> };

async function cardRow(page: Page) {
  return page.evaluate(() => {
    const selector = '.assessment-card, .assessment-editor-outline, .assessment-screens__block, .assessment-screens__sample, .assessment-editor-list > li:has([data-open]), .assessment-preview__frame';
    const area = document.querySelector('.assessment-skin')!.getBoundingClientRect();
    const boxes = [...document.querySelectorAll(selector)]
      .filter((element) => element.getClientRects().length && !element.parentElement!.closest(selector))
      .map((element) => { const r = element.getBoundingClientRect(); return { x: (r.left - area.left) / area.width, w: r.width / area.width, top: Math.round(r.top) }; });
    const firstTop = Math.min(...boxes.map((box) => box.top));
    const row = boxes.filter((box) => Math.abs(box.top - firstTop) < 4);
    return { columns: row.length, fill: Math.max(...boxes.map((box) => box.x + box.w)), row };
  });
}

const implementations: Rule[] = [
  {
    name: 'the page does not scroll sideways',
    check: async (page) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    },
  },
  {
    // 14 px for text; badges, captions in capitals and the contents list of the questions may be 12 px, as in the mockup.
    name: 'all text is at least 14 px',
    check: async (page) => {
      const small = await page.evaluate(() => {
        const found: string[] = [];
        const walker = document.createTreeWalker(document.querySelector('.assessment-skin')!, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = (node.textContent ?? '').trim();
          const element = node.parentElement!;
          const style = getComputedStyle(element);
          if (!text || !element.getClientRects().length || style.visibility === 'hidden') continue;
          const captionSize = style.textTransform === 'uppercase' || Boolean(element.closest('.ds-badge, [class*=badge], .assessment-editor-outline'));
          if (element.closest('.assessment-preview__frame')) continue; // the learner screens inside the frame are redone in the learner-screens PR
          if (parseFloat(style.fontSize) < (captionSize ? 12 : 14)) found.push(`${text.slice(0, 40)} ${style.fontSize} <${element.tagName.toLowerCase()} class="${String(element.className).slice(0, 60)}">`);
        }
        return found;
      });
      expect(small).toEqual([]);
    },
  },
  {
    name: 'the text contrast is at least AA',
    check: async (page) => {
      const weak = await page.evaluate(() => {
        const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
        const luminance = ([r, g, b]: number[]) => [r!, g!, b!].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
        const background = (element: Element | null): number[] => {
          for (let node = element; node; node = node.parentElement) {
            const [r, g, b, a = 1] = channels(getComputedStyle(node).backgroundColor);
            if (a! > 0.9) return [r!, g!, b!];
          }
          return [255, 255, 255];
        };
        const found: string[] = [];
        const walker = document.createTreeWalker(document.querySelector('.assessment-skin')!, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = (node.textContent ?? '').trim();
          const element = node.parentElement!;
          const style = getComputedStyle(element);
          if (!text || !element.getClientRects().length || element.closest('button:disabled, [disabled]')) continue;
          const a = luminance(channels(style.color));
          const c = luminance(background(element));
          const ratio = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          if (ratio < (large ? 3 : 4.5)) found.push(`${text.slice(0, 30)} ${ratio.toFixed(1)}`);
        }
        return found;
      });
      expect(weak).toEqual([]);
    },
  },
  {
    name: 'the cards stand side by side',
    check: async (page, key) => {
      expect((await cardRow(page)).columns, 'cards in the first row').toBe(reference[key]!.columns);
    },
  },
  {
    name: 'the content uses the width of the page',
    check: async (page, key) => {
      expect((await cardRow(page)).fill, 'right edge of the content').toBeGreaterThan(reference[key]!.fill - 0.1);
    },
  },
  {
    // Where the cards of the first row stand and how wide they are, against the mockup at the same width.
    name: 'the layout follows the mockup',
    check: async (page, key) => {
      const { row } = await cardRow(page);
      reference[key]!.firstRow.forEach((card, index) => {
        expect(Math.abs(row[index]!.x - card.x), `card ${index + 1} position`).toBeLessThanOrEqual(0.1);
        expect(Math.abs(row[index]!.w - card.w), `card ${index + 1} width`).toBeLessThanOrEqual(0.1);
      });
    },
  },
  {
    // The look of the mockup: its colours, its fonts, the text size.
    name: 'the look follows the mockup',
    check: async (page) => {
      const look = await page.evaluate(() => {
        const skin = document.querySelector('.assessment-skin')!;
        const style = getComputedStyle(skin);
        const heading = getComputedStyle(skin.querySelector('h1')!).fontFamily;
        return {
          accent: style.getPropertyValue('--color-primary').trim(), surface: style.getPropertyValue('--color-surface').trim(),
          background: getComputedStyle(document.querySelector('.admin-shell')!).backgroundColor,
          body: style.fontFamily, size: style.fontSize, heading,
          fonts: document.fonts.check('15px "Inter Variable"') && document.fonts.check('600 16px "Space Grotesk Variable"'),
        };
      });
      expect(look.accent).toBe('#2f5bea');
      expect(look.surface).toBe('#fff');
      expect(look.background).toBe('rgb(243, 245, 249)');
      expect(look.body).toContain('Inter');
      expect(look.heading).toContain('Space Grotesk');
      expect(look.size).toBe('15px');
      expect(look.fonts).toBe(true);
    },
  },
];

const rules = config.rules.map((entry) => ({ ...implementations.find((rule) => rule.name === entry.name)!, ...entry }));

test('the reference of the mockup is in the repository', () => {
  for (const tab of tabs) for (const width of widths) {
    expect(existsSync(`${referenceDir}assessment-editor/${tab}-${width}.png`), `${tab}-${width}.png`).toBe(true);
    expect(reference[`${tab}-${width}`], `layout of ${tab}-${width}`).toBeDefined();
  }
});

test('the rules were not weakened', () => {
  expect(config.rules.map((rule) => rule.name).sort(), 'rules.json and the checks must list the same rules').toEqual(implementations.map((rule) => rule.name).sort());
  // Comparison with main (rule removed or postponed, currentPr lowered): scripts/check-mockup-rules.mjs in CI.
});

test('the fonts of the editor come from the app, not from another site', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (request) => { if (request.resourceType() === 'font') fonts.push(request.url()); });
  await openTypedAssessment(page, { role: 'admin' });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=main`);
  await page.evaluate(() => document.fonts.ready);
  const origin = new URL(page.url()).origin;
  expect(fonts.length, 'font files were loaded').toBeGreaterThan(0);
  expect(fonts.filter((url) => !url.startsWith(origin))).toEqual([]);
});

for (const width of widths) {
  for (const tab of tabs) {
    for (const rule of rules) {
      test(`${tab} at ${width}: ${rule.name}`, async ({ page }) => {
        test.skip(rule.fromPr > currentPr, `switched on in PR ${rule.fromPr}`);
        await page.setViewportSize({ width, height: 900 });
        await openTypedAssessment(page, { role: 'admin' });
        await page.route(`**/api/v1/assessments/${typedAssessmentId}/feedback`, (route) => route.fulfill({ json: {
          enabled: true, required: false, title: 'Как вам тест?', thanks: 'Спасибо за ответ', mode: 'graded',
          questions: [{ id: '38800000-0000-4000-8000-0000000000f1', text: 'Насколько понятным был материал?', required: false, type: 'stars' }],
        } }));
        await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=${tab}`);
        await expect(page.getByRole('main')).toBeVisible();
        await page.waitForFunction(() => document.querySelector('.assessment-skin') !== null);
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        await rule.check(page, `${tab}-${width}`);
      });
    }
  }
}
