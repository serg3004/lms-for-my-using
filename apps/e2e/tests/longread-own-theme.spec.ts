import { expect, test } from '@playwright/test';
import { longreadReaderServer } from '../fixtures/longread-reader.js';

// The longread has its own colours: the appearance of the whole LMS (--color-primary on the page) does not repaint it.
test('the reader keeps its own accent when the LMS appearance changes the primary colour', async ({ page }) => {
  const server = longreadReaderServer(); await server.attach(page);
  const reader = page.locator('section.longread-reader');
  await expect(reader).toBeVisible();
  await page.evaluate(() => document.documentElement.style.setProperty('--color-primary', 'rgb(200, 0, 0)'));
  expect(await reader.evaluate((el) => getComputedStyle(el).getPropertyValue('--color-primary').trim().toLowerCase())).toBe('#4f46e5');
  const own = await reader.evaluate((el) => getComputedStyle(el).getPropertyValue('--color-primary').trim());
  expect(own).not.toContain('200');
});
