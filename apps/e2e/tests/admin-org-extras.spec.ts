import { loginAsDemoAdmin } from '../fixtures/admin-login.js';
import { expect, test } from '../fixtures/isolated-test.js';

// Stages 27.8 and 28.8: the tabs of the organization screen: a dynamic group collects people by its rule, a competency is added,
// a structure snapshot is saved and the data is checked. The old addresses open the matching tab.
test('organization tabs: dynamic group, competency, structure snapshot and data check', async ({ page }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  await loginAsDemoAdmin(page);

  await page.goto('/admin/departments?tab=groups');
  await page.getByRole('button', { name: /Создать группу/ }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Название').fill(`Авто ${stamp}`);
  await dialog.getByLabel('Собирать автоматически').check();
  await dialog.getByRole('combobox', { name: 'Роль', exact: true }).selectOption('learner');
  await expect(dialog.getByText(/Сейчас подходит: \d+ чел\./)).toBeVisible();
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).not.toBeVisible();
  const card = page.locator('section.hd-card').filter({ has: page.getByRole('heading', { name: `Авто ${stamp}` }) });
  await expect(card.getByText('Авто', { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Пересчитать' })).toBeVisible();
  await card.getByRole('button', { name: `Удалить группу «Авто ${stamp}»` }).click();
  await page.locator('dialog[open]').filter({ hasText: 'Удалить группу?' }).getByRole('button', { name: 'Удалить' }).click();
  await expect(card).toHaveCount(0);

  await page.goto('/admin/competencies');
  await expect(page.getByRole('tab', { name: /^Компетенции/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Новая компетенция' }).click();
  const competency = page.locator('dialog[open]');
  await competency.getByLabel('Название').fill(`Касса ${stamp}`);
  await competency.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('button', { name: `Изменить компетенцию «Касса ${stamp}»` })).toBeVisible();

  await page.getByRole('tab', { name: /^История/ }).click();
  await page.getByLabel('Название снимка').fill(`До изменений ${stamp}`);
  await page.getByRole('button', { name: 'Сохранить снимок' }).click();
  // Other specs create and move departments of the same organization at the same time, so "nothing changed" is not guaranteed:
  // what this spec proves is that the snapshot is saved, chosen and compared with the live structure.
  await expect(page.getByRole('option', { name: new RegExp(`До изменений ${stamp}`) })).toBeAttached();
  await expect(page.getByRole('heading', { name: 'Что изменилось с тех пор' })).toBeVisible();

  await page.goto('/admin/org-structure-tools');
  await expect(page.getByRole('tab', { name: 'Импорт и синхронизация' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Проверить сейчас' }).click();
  await expect(page.getByRole('heading', { name: 'Расхождения' })).toBeVisible();

  await page.getByRole('tab', { name: 'Схема' }).click();
  await expect(page.getByRole('heading', { name: 'Схема подразделений' })).toBeVisible();
});
