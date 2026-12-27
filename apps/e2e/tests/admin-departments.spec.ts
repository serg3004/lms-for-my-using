import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/isolated-test.js';

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.locator('input[name="organizationId"]').fill('demo-company');
  await page.locator('input[name="email"]').fill('admin@demo.com');
  await page.locator('input[name="password"]').fill('Demo1234!');
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin$/);
}

const dialogOf = (page: Page, title: string) => page.locator('dialog[open]').filter({ hasText: title });
const branch = (page: Page, name: string) => page.getByRole('list', { name: 'Дерево подразделений' }).getByRole('button', { name: new RegExp(name) });

// Stage 28.8: the organization is one screen; everything about a department happens on its card.
test('admin creates a department tree, edits, moves, archives, restores and deletes a department', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const rootName = `E2E Root ${suffix}`;
  const childName = `E2E Child ${suffix}`;
  const renamed = `${childName} updated`;

  await loginAsAdmin(page);
  await page.goto('/admin/departments');
  await expect(page.getByRole('heading', { name: 'Организационная структура', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Подразделения/ })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'Подразделение верхнего уровня' }).click();
  const create = dialogOf(page, 'Новое подразделение');
  await create.getByLabel('Название').fill(rootName);
  await create.getByRole('button', { name: 'Создать' }).click();
  await expect(create).not.toBeVisible();
  await expect(branch(page, rootName)).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('heading', { name: rootName, level: 2 })).toBeVisible();

  await page.getByRole('button', { name: 'Вложенное' }).click();
  const nested = dialogOf(page, 'Новое вложенное подразделение');
  await nested.getByLabel('Название').fill(childName);
  await nested.getByRole('button', { name: 'Создать' }).click();
  await expect(nested).not.toBeVisible();
  await expect(page.getByRole('heading', { name: childName, level: 2 })).toBeVisible();

  // Rename and move to the top level in one «Сохранить».
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: childName, level: 2 }) });
  await card.getByLabel('Название').first().fill(renamed);
  await card.getByLabel('Вышестоящее').selectOption('');
  await card.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('heading', { name: renamed, level: 2 })).toBeVisible();

  // Into the archive and back.
  await page.getByText('Дополнительно', { exact: true }).click();
  await page.getByRole('button', { name: 'В архив', exact: true }).click();
  await dialogOf(page, 'Убрать подразделение в архив?').getByRole('button', { name: 'В архив' }).click();
  await expect(branch(page, renamed)).toHaveCount(0);
  await page.getByText(/^В архиве \(\d+\)$/).click();
  await page.getByRole('listitem').filter({ hasText: renamed }).getByRole('button', { name: 'Восстановить' }).click();
  await expect(branch(page, renamed)).toBeVisible();

  // Delete for good.
  await branch(page, renamed).click();
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  await dialogOf(page, 'Удалить подразделение?').getByRole('button', { name: 'Удалить' }).click();
  await expect(branch(page, renamed)).toHaveCount(0);
  await expect(branch(page, rootName)).toBeVisible();
});

test('admin manages department types', async ({ page }, testInfo) => {
  await loginAsAdmin(page);
  await page.goto('/admin/departments');

  await page.getByRole('button', { name: 'Подразделение верхнего уровня' }).click();
  const create = dialogOf(page, 'Новое подразделение');
  await create.getByLabel('Название').fill(`E2E Typed ${testInfo.workerIndex}-${Date.now()}`);
  await create.getByRole('button', { name: 'Создать' }).click();
  await expect(create).not.toBeVisible();

  await page.getByText('Дополнительно', { exact: true }).click();
  await page.getByRole('button', { name: 'Типы подразделений' }).click();
  const dialog = dialogOf(page, 'Типы подразделений');
  await expect(dialog).toBeVisible();

  const code = `e2e-type-${Date.now()}`;
  await dialog.getByLabel('Код').fill(code);
  await dialog.getByLabel('Название').fill('E2E Type');
  await dialog.getByRole('button', { name: 'Добавить' }).click();

  // Filtered by the run-unique code, not the shared "E2E Type" name, so this can't collide
  // with a leftover row from another run of this same test against a long-lived database.
  const row = dialog.getByRole('listitem').filter({ hasText: code });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'В архив' }).click();
  await expect(row.getByText('В архиве', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Восстановить' }).click();
  await expect(row.getByText('В архиве', { exact: true })).not.toBeVisible();
});
