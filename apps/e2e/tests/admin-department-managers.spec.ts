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
  await page.getByRole('button', { name: /Добавить корневое подразделение/ }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Добавить корневое подразделение' });
  await dialog.getByLabel('Название').fill(name);
  await dialog.getByRole('button', { name: 'Создать' }).click();
  await expect(dialog).not.toBeVisible();
}

// One test, one admin login: department managers, the department users page, and Position CRUD
// share the same account-level login rate limit as every other admin-flow spec in this suite
// (5 logins/minute), so this covers PR 273 and PR 275 surfaces without adding a second admin
// login to the shared budget -- a dedicated admin-positions.spec.ts previously pushed the login
// count for this window over the limit and made the instructor-workspace suite flake.
test('admin manages department managers, department users, and positions', async ({ page }, testInfo) => {
  // One long path (two people, a position, three departments, a transfer): on a loaded CI runner it does not always fit into the default 30 seconds.
  test.setTimeout(90_000);
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const managerEmail = `e2e-manager-${suffix}@example.invalid`;
  const memberEmail = `e2e-member-${suffix}@example.invalid`;
  const deptName = `E2E Managed Dept ${suffix}`;
  const fromName = `E2E From ${suffix}`;
  const toName = `E2E To ${suffix}`;
  const positionCode = `e2e-lead-${suffix}`;
  const positionTitle = `E2E Team Lead ${suffix}`;

  await loginAsAdmin(page);
  await createLearner(page, managerEmail);
  await createLearner(page, memberEmail);

  // ── Position CRUD: create, edit, archive, restore (PR 275) ──
  await page.goto('/admin/positions');
  await page.getByRole('button', { name: 'Добавить должность' }).click();
  const createPositionDialog = page.getByRole('dialog').filter({ hasText: 'Добавить должность' });
  await createPositionDialog.getByLabel('Код').fill(positionCode);
  await createPositionDialog.getByLabel('Название').fill(positionTitle);
  await createPositionDialog.getByRole('button', { name: 'Создать' }).click();
  await expect(createPositionDialog).not.toBeVisible();

  const positionRow = page.getByRole('row').filter({ hasText: positionTitle });
  await expect(positionRow).toBeVisible();
  await expect(positionRow.getByText('Активна')).toBeVisible();

  await positionRow.getByRole('button', { name: 'В архив' }).click();
  await expect(positionRow.getByText('В архиве')).toBeVisible();
  // Restored before use below -- an archived Position cannot be assigned to a new membership.
  await positionRow.getByRole('button', { name: 'Восстановить' }).click();
  await expect(positionRow.getByText('Активна')).toBeVisible();

  // ── Department managers: assign a primary DIRECT manager, see it in the tree, close it ──
  await page.goto('/admin/departments');
  await createRootDepartment(page, deptName);

  const tree = page.getByRole('tree', { name: 'Дерево подразделений' });
  const item = tree.getByRole('treeitem', { name: new RegExp(deptName) });
  await item.click();

  const detail = page.getByRole('article').filter({ hasText: deptName });
  // Scoped by its own <h4>, not hasText -- the "Manager inheritance" subsection also contains
  // the word "Прямой" as a <label>, so a substring filter would match both subsections.
  const directSection = detail.locator('.admin-manager-subsection').filter({ has: page.getByRole('heading', { name: 'Прямой', level: 4 }) });
  await directSection.locator('input[type="search"]').fill(managerEmail);
  await directSection.locator('select').selectOption({ label: 'Candidate Manager' });
  await directSection.getByRole('button', { name: 'Добавить' }).click();
  await expect(directSection.getByText('Candidate Manager')).toBeVisible();

  // The tree badge shows the primary manager's name once the effective set is fetched.
  await expect(item.getByText('Candidate Manager', { exact: false })).toBeVisible();

  await directSection.getByRole('button', { name: 'Закрыть' }).click();
  await expect(directSection.getByText('Руководители не назначены.')).toBeVisible();

  // ── Department users: add an additional membership as primary and transfer it ──
  await createRootDepartment(page, fromName);
  await createRootDepartment(page, toName);

  await tree.getByRole('treeitem', { name: new RegExp(fromName) }).click();
  await page.getByRole('link', { name: 'Сотрудники' }).click();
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
