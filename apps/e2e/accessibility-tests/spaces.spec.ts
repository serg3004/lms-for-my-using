import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { installSpacesMocks } from '../fixtures/spaces.js';

for (const width of [375, 1440]) {
  for (const owner of [true, false]) {
    test(`spaces page of ${owner ? 'the account owner' : 'an administrator'} is accessible at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await installSpacesMocks(page, { owner });
      await page.goto('/admin/spaces');
      await expect(page.getByRole('heading', { name: 'Пространства', level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Головной офис', level: 2 })).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(result.violations).toEqual([]);
    });
  }

  test(`new space and space management windows are accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await installSpacesMocks(page);
    await page.goto('/admin/spaces');
    await page.getByRole('button', { name: 'Новое пространство' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Управление' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  });

  test(`switch-account window is accessible at ${width}px`, async ({ page }) => {
    test.skip(width < 1000, 'the profile button is in the top bar of wide screens only; narrow screens use the side menu');
    await page.setViewportSize({ width, height: 900 });
    await installSpacesMocks(page);
    await page.goto('/admin/spaces');
    await page.locator('.shell-profile').click();
    await expect(page.getByRole('dialog', { name: 'Сменить аккаунт' })).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  });
}
