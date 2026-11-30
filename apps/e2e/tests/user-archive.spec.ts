import { expect, test, type Page } from '@playwright/test';

import { installUserArchiveMocks } from '../fixtures/user-archive.js';

const openMenu = (page: Page) => page.getByRole('button', { name: /Ещё действия/ }).click();
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name });

test('PR 495: the administrator sees the impact, archives a user and restores them', async ({ page }) => {
  const calls = await installUserArchiveMocks(page);
  await page.goto('/admin/users');
  await openMenu(page);
  await expect(menuItem(page, 'Архивировать')).toBeVisible();

  await menuItem(page, 'Архивировать').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Незавершённые сессии наблюдения: 2');
  await expect(dialog).toContainText('единственный преподаватель: Охрана труда');
  await expect(dialog).toContainText('Открытые назначения курсов: 3');
  await dialog.getByRole('button', { name: 'Архивировать' }).click();

  await openMenu(page);
  await expect(menuItem(page, 'Восстановить')).toBeVisible();
  expect(calls.statusBodies).toEqual([{ status: 'archived', confirm: true }]);
  // An archived row offers "Восстановить", no password actions and no second archiving.
  await expect(menuItem(page, 'Архивировать')).toHaveCount(0);
  await expect(menuItem(page, 'Сбросить пароль')).toHaveCount(0);

  await menuItem(page, 'Восстановить').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Восстановить' }).click();
  await openMenu(page);
  await expect(menuItem(page, 'Архивировать')).toBeVisible();
  expect(calls.statusBodies[1]).toEqual({ status: 'active' });
});

test('PR 495: a manager is not offered archiving', async ({ page }) => {
  await installUserArchiveMocks(page, ['manager']);
  await page.goto('/admin/users');
  await openMenu(page);
  await expect(menuItem(page, 'Деактивировать')).toBeVisible();
  await expect(menuItem(page, 'Архивировать')).toHaveCount(0);
});
