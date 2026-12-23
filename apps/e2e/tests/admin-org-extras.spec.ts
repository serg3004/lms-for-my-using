import { loginAsDemoAdmin } from '../fixtures/admin-login.js';
import { expect, test } from '../fixtures/isolated-test.js';

// Stage 27.8: a dynamic group collects people by its rule, a competency is added, and a structure snapshot is saved.
test('organization: dynamic group, competency and structure snapshot', async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  await loginAsDemoAdmin(page);

  await page.goto('/admin/groups');
  await page.getByRole('button', { name: 'Добавить группу' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Название').fill(`Авто ${stamp}`);
  await dialog.getByLabel('Собирать сотрудников автоматически').check();
  await dialog.getByLabel('Роль', { exact: true }).selectOption('learner');
  await expect(dialog.getByText(/Сейчас подходит: \d+ чел\./)).toBeVisible();
  await dialog.getByRole('button', { name: 'Создать' }).click();
  const row = page.getByRole('row').filter({ hasText: `Авто ${stamp}` });
  await expect(row).toContainText('Авто');
  await expect(row.getByRole('button', { name: 'Пересчитать' })).toBeVisible();

  await page.goto('/admin/competencies');
  await page.getByRole('button', { name: 'Новая компетенция' }).first().click();
  const competency = page.locator('dialog[open]');
  await competency.getByLabel('Название').fill(`Касса ${stamp}`);
  await competency.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.locator('strong', { hasText: `Касса ${stamp}` })).toBeVisible();

  await page.goto('/admin/org-structure-tools');
  await page.getByLabel('Название снимка').fill(`До изменений ${stamp}`);
  await page.getByRole('button', { name: 'Сохранить снимок' }).click();
  // Other specs create and move departments of the same organization at the same time, so "nothing changed" is not guaranteed:
  // what this spec proves is that the snapshot is saved, chosen and compared with the live structure.
  await expect(page.getByRole('option', { name: new RegExp(`До изменений ${stamp}`) })).toBeAttached();
  await expect(page.getByRole('heading', { name: 'Что изменилось с тех пор' })).toBeVisible();
  await expect(page.getByText('Структура не менялась.').or(page.locator('.admin-snapshot-changes'))).toBeVisible();
});
