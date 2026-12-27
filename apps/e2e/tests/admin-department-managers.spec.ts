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

async function createLearner(page: Page, email: string) {
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Добавить пользователя' }).click();
  const dialog = page.getByRole('dialog', { name: 'Добавить пользователя' });
  await dialog.getByLabel('Фамилия').fill('Manager');
  await dialog.getByLabel('Имя').fill('Candidate');
  await dialog.getByLabel('Почта', { exact: true }).fill(email);
  await dialog.getByRole('button', { name: 'Ещё', exact: true }).click();
  await dialog.getByLabel('Пароль (необязательно)').fill('Temporary123!');
  await dialog.getByRole('radio', { name: /^Ученик/ }).click();
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

async function createRootDepartment(page: Page, name: string) {
  await page.getByRole('button', { name: 'Подразделение верхнего уровня' }).click();
  const dialog = page.locator('dialog[open]').filter({ hasText: 'Новое подразделение' });
  await dialog.getByLabel('Название').fill(name);
  await dialog.getByRole('button', { name: 'Создать' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
}

// One test, one admin login: department managers, the department users page, and positions
// share the same account-level login rate limit as every other admin-flow spec in this suite
// (5 logins/minute), so this covers these surfaces without adding a second admin
// login to the shared budget.
test('admin manages department managers, department users, and positions', async ({ page }, testInfo) => {
  // One long path (two people, a position, three departments, a transfer): on a loaded CI runner it does not always fit into the default 30 seconds.
  test.setTimeout(90_000);
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const managerEmail = `e2e-manager-${suffix}@example.invalid`;
  const memberEmail = `e2e-member-${suffix}@example.invalid`;
  const deptName = `E2E Managed Dept ${suffix}`;
  const fromName = `E2E From ${suffix}`;
  const toName = `E2E To ${suffix}`;
  const positionTitle = `E2E Team Lead ${suffix}`;

  await loginAsAdmin(page);
  await createLearner(page, managerEmail);
  await createLearner(page, memberEmail);

  // ── Positions: create, edit, archive, restore ──
  await page.goto('/admin/positions');
  await page.getByRole('button', { name: 'Новая должность' }).click();
  const createPosition = page.locator('dialog[open]').filter({ hasText: 'Новая должность' });
  await createPosition.getByLabel('Название').fill(positionTitle);
  await createPosition.getByRole('button', { name: 'Сохранить' }).click();
  await expect(createPosition).not.toBeVisible();

  const position = page.getByRole('article', { name: positionTitle });
  await expect(position).toBeVisible();
  await position.getByRole('button', { name: 'Изменить курсы' }).click();
  const editPosition = page.locator('dialog[open]').filter({ hasText: 'Курсы должности' });
  await editPosition.getByText('Дополнительно', { exact: true }).click();
  await editPosition.getByRole('button', { name: 'В архив' }).click();
  await expect(position).toHaveCount(0);
  // Restored before use below -- an archived Position cannot be assigned to a new membership.
  await page.getByText(/^В архиве \(\d+\)$/).click();
  await page.getByRole('listitem').filter({ hasText: positionTitle }).getByRole('button', { name: 'Восстановить' }).click();
  await expect(position).toBeVisible();

  // ── Department managers: assign a direct head on the department card, then close it ──
  await page.goto('/admin/departments');
  await createRootDepartment(page, deptName);
  await page.getByText('Дополнительно', { exact: true }).click();
  const direct = page.getByRole('region', { name: 'Прямой руководитель' });
  await direct.getByLabel('Добавить: Прямой руководитель').selectOption({ label: 'Manager Candidate' });
  await direct.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(direct.getByRole('listitem').filter({ hasText: 'Candidate' })).toBeVisible();
  await direct.getByRole('button', { name: 'Снять' }).click();
  await expect(direct.getByText('Не назначен')).toBeVisible();

  // ── Department users: add an additional membership as primary and transfer it ──
  await createRootDepartment(page, fromName);
  await createRootDepartment(page, toName);

  await page.getByRole('list', { name: 'Дерево подразделений' }).getByRole('button', { name: new RegExp(fromName) }).click();
  await page.getByText('Дополнительно', { exact: true }).click();
  await page.getByRole('link', { name: 'Состав и должности' }).click();
  await expect(page).toHaveURL(/\/admin\/departments\/.+\/users$/);
  await expect(page.getByRole('heading', { name: fromName })).toBeVisible();

  await page.locator('.admin-membership-add input[type="search"]').fill(memberEmail);
  // Two <select> elements now live in .admin-membership-add (user picker, then the PR 275
  // Position picker) -- targeted by aria-label to avoid a Playwright strict-mode violation.
  await page.locator('.admin-membership-add').getByLabel('Выберите пользователя…').selectOption({ label: 'Candidate Manager' });
  await page.locator('.admin-membership-add').getByLabel('Выберите должность (необязательно)…').selectOption({ label: positionTitle });
  // Checked so the row is a PRIMARY membership -- Transfer only appears on primary rows (it moves
  // a user's primary department, which would be misleading to offer on an additional membership).
  await page.locator('.admin-membership-add input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Добавить' }).click();

  const row = page.getByRole('row').filter({ hasText: 'Candidate Manager' });
  await expect(row).toBeVisible();
  await expect(row.getByText('Основное')).toBeVisible();

  await row.getByRole('button', { name: 'Перевести' }).click();
  const transferDialog = page.getByRole('dialog').filter({ hasText: 'Перевести' });
  await transferDialog.getByLabel('Поиск по названию или коду…').fill(toName);
  // Two <select> elements now live in the dialog (target department, then the PR 275 Position
  // picker) -- targeted by aria-label to avoid a Playwright strict-mode violation.
  await transferDialog.getByLabel('Выберите целевое подразделение…').selectOption({ label: toName });
  await transferDialog.getByLabel('Выберите должность (необязательно)…').selectOption({ label: positionTitle });
  await transferDialog.getByRole('button', { name: 'Перевести' }).click();
  await expect(transferDialog).not.toBeVisible();

  await expect(page.getByText('Нет текущих сотрудников.')).toBeVisible();
});
