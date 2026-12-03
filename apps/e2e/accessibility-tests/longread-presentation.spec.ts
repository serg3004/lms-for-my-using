import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import type { LongreadReaderDocument } from '../../web/src/shared/api/longreads.js';
import { longreadReaderServer } from '../fixtures/longread-reader.js';

for (const width of [375, 1440]) test(`longread slides keep chapter gates and reading position at ${width}px`, async ({ page }) => {
  const server = longreadReaderServer({ readingOrder: 'sequential', slides: true, chapterReward: true });
  const id = '38500000-0000-4000-8000-000000000601';
  server.draft.chapters[0]!.blocks.push({ id, type: 'continue', schemaVersion: 1, known: true,
    title: null, hidden: false, content: {} });
  let passed = false;
  let current: LongreadReaderDocument;
  let completedAt: string | null = null;
  const project = (data: LongreadReaderDocument) => {
    current = data;
    return {
      ...data,
      navigation: completedAt ? data.navigation : { ...data.navigation, allowedAnchors: ['intro'], nextAnchor: null },
      completion: { version: 1, completed: !!completedAt, requiredCount: 1, completedCount: Number(!!completedAt),
        percentage: completedAt ? 100 : 0,
        chapters: [{ anchor: 'intro', accessible: true, required: true, completedAt,
          reasons: passed ? [] : [{ code: 'continue_required' as const }],
          gates: [{ blockId: id, passed, reasons: [] }] }] },
    };
  };
  await page.emulateMedia({ reducedMotion: width === 375 ? 'reduce' : 'no-preference' });
  await page.setViewportSize({ width, height: 900 });
  await server.attach(page, { project, beforeNavigate: async () => {
    await page.route('**/completion', async (route) => {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ version: 1, chapter: 'intro' });
      if (body.blockId) { expect(body.blockId).toBe(id); passed = true; }
      else { expect(passed).toBe(true); completedAt = new Date().toISOString(); }
      await route.fulfill({ json: project(current) });
    });
  } });
  const reader = page.locator('.longread-reader');
  const heading = reader.locator('[data-chapter-title]');
  const next = reader.getByRole('button', { name: 'Следующая глава' });
  const complete = reader.getByRole('button', { name: 'Завершить главу' });
  const navigations = () => server.writes.filter(({ body }) => body.mode === 'navigate').map(({ body }) => body.chapter);
  await expect(reader.getByText('Слайд 1 из 3')).toBeVisible();
  await expect(next).toBeDisabled();
  await heading.press('ArrowRight');
  expect(navigations()).toEqual(['intro']);
  await expect(complete).toBeDisabled();
  await reader.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(next).toBeDisabled();
  await complete.click();
  const reward = reader.getByText('Поздравляем, лонгрид завершён!');
  await expect(reward).toBeVisible();
  await expect(reward).toHaveCSS('animation-name', width === 375 ? 'none' : 'lr-reward-in');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const axe = await new AxeBuilder({ page }).include('.longread-reader').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations).toEqual([]);

  if (width === 375) {
    await reader.locator('.lr-chapter-body').evaluate((body) => {
      const start = new Touch({ identifier: 1, target: body, clientX: 245, clientY: 180 });
      const end = new Touch({ identifier: 1, target: body, clientX: 125, clientY: 182 });
      body.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start] }));
      body.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end] }));
    });
  } else await heading.press('ArrowRight');
  await expect(reader.getByText('Слайд 2 из 3')).toBeVisible();
  await expect(heading).toBeFocused();
  await reader.locator('.lr-reading-preferences summary').first().click();
  await reader.getByRole('checkbox', { name: 'Режим «Слайды»' }).uncheck();
  await expect(reader.getByText('Слайд 2 из 3')).toHaveCount(0);
  await expect(heading).toHaveText(server.draft.chapters[1]!.title);
  expect(navigations()).toEqual(['intro', 'practice']);
  await page.reload();
  await expect(reader).toBeVisible();
  await expect(reader.locator('.lr-slides')).toHaveCount(0);
  await expect(heading).toHaveText(server.draft.chapters[1]!.title);
});
