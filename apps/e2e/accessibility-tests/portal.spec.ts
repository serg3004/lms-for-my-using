import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { installPortalMocks } from '../fixtures/portal-learner.js';

/** Stage 27.22: the six screens of the learner's portal pass the accessibility scan in every language, on a phone and a desktop, in every colour mode. */
const pages = ['/learn', '/learn/courses', '/learn/assessments', '/learn/certificates', '/learn/materials', '/learn/notifications'];
const tags = ['wcag2a', 'wcag2aa', 'wcag21aa'];

async function scan(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  await expect(page.locator('main h1, main [role="status"]').first()).toBeVisible();
  // the page, not the shell, is what is judged here; the shell is scanned by the admin spec
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const locale of ['ru', 'en', 'kk', 'zh'] as const) {
  for (const path of pages) {
    test(`portal ${path} is accessible in ${locale} on a desktop`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await installPortalMocks(page, locale);
      await scan(page, path);
    });
  }
}

for (const path of pages) {
  test(`portal ${path} is accessible on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await installPortalMocks(page);
    await scan(page, path);
  });
}

for (const mode of ['dark', 'contrast']) {
  for (const path of pages) {
    test(`portal ${path} is accessible in the ${mode} mode`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript((value) => { localStorage.setItem('lms.themeMode', value); }, mode);
      await installPortalMocks(page);
      await scan(page, path);
    });
  }
}
