import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { installLookAiMocks } from '../fixtures/look-ai.js';

for (const width of [375, 1440]) {
  test(`appearance page is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await installLookAiMocks(page);
    await page.goto('/admin/appearance');
    await expect(page.getByRole('heading', { name: 'Оформление', level: 1 })).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(result.violations).toEqual([]);
  });

  test(`AI settings page is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await installLookAiMocks(page);
    await page.goto('/admin/ai');
    await expect(page.getByRole('heading', { name: 'AI', level: 1 })).toBeVisible();
    await expect(page.getByText('Анна Автор')).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(result.violations).toEqual([]);
  });

  test(`helper settings dialog is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await installLookAiMocks(page);
    await page.goto('/admin/appearance');
    // The top bar has the button on every width (on a phone too, as in the reference), the menu has its own copy.
    await page.getByRole('banner').getByRole('button', { name: 'Помощник, эффекты и звук' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Помощник, эффекты и звук' })).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(result.violations).toEqual([]);
  });
}
