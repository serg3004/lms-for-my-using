import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/isolated-test.js';

const API = 'http://127.0.0.1:3000/api/v1';

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.locator('input[name="organizationId"]').fill('demo-company');
  await page.locator('input[name="email"]').fill('admin@demo.com');
  await page.locator('input[name="password"]').fill('Demo1234!');
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin$/);
}

// Stage 27.7: scenario S-37 of the reference (filters as chips, a saved view of the people list).
test('people: filter chips and saved view, blocking, switching the area', async ({ page, isolatedUser: base }) => {
  const isolatedUser = { ...base, email: base.email.replace('@', `-${Date.now()}@`) };
  // One sign-in for the whole scenario: the demo administrator may sign in only 5 times a minute.
  await loginAsAdmin(page);
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: 'Пользователи' })).toBeVisible();

  const filters = page.getByRole('group', { name: 'Фильтры' });
  await filters.getByRole('button', { name: /Добавить фильтр/ }).click();
  await page.getByRole('menuitem', { name: 'Роль', exact: true }).click();
  await filters.getByLabel('Роль', { exact: true }).selectOption('admin');
  await expect(filters.getByLabel('Роль', { exact: true })).toHaveValue('admin');
  const rows = page.getByRole('row').filter({ hasText: 'admin@demo.com' });
  await expect(rows.first()).toBeVisible();

  const views = page.getByRole('group', { name: 'Сохранённые виды' });
  await views.getByPlaceholder('Название вида').fill('Только администраторы');
  await views.getByRole('button', { name: 'Сохранить вид' }).click();
  await expect(views.getByRole('button', { name: 'Только администраторы', exact: true })).toBeVisible();

  await page.reload();
  await expect(filters.getByLabel('Роль', { exact: true })).toHaveCount(0);
  await page.getByRole('group', { name: 'Сохранённые виды' }).getByRole('button', { name: 'Только администраторы', exact: true }).click();
  await expect(filters.getByLabel('Роль', { exact: false }).first()).toHaveValue('admin');
  await filters.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(filters.getByLabel('Роль', { exact: true })).toHaveCount(0);

  // Stage 27.7: scenario S-32 (a blocked person cannot sign in, the change is in the audit log).
  await page.getByRole('button', { name: 'Создать пользователя' }).click();
  const dialog = page.getByRole('dialog', { name: 'Создать пользователя' });
  await dialog.getByLabel('Фамилия').fill('Blocked');
  await dialog.getByLabel('Имя').fill('Person');
  await dialog.getByLabel('Email').fill(isolatedUser.email);
  await dialog.getByLabel('Пароль (необязательно)').fill('Temporary123!');
  await dialog.getByLabel('Роль', { exact: true }).selectOption('learner');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).not.toBeVisible();

  await page.getByLabel('Поиск пользователей').fill(isolatedUser.email);
  const row = page.getByRole('row').filter({ hasText: isolatedUser.email });
  await row.getByRole('button', { name: /Ещё действия/ }).click();
  await page.getByRole('menuitem', { name: 'Деактивировать' }).click();
  await page.getByRole('dialog', { name: 'Деактивировать пользователя' }).getByRole('button', { name: 'Деактивировать', exact: true }).click();
  await expect(row.getByText('Заблокирован')).toBeVisible();

  const refused = await page.request.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email: isolatedUser.email, password: 'Temporary123!' } });
  expect(refused.ok()).toBe(false);

  const audit = await page.request.get(`${API}/audit-log?action=user.status_changed&targetType=user&pageSize=50`);
  expect(audit.ok()).toBe(true);
  expect(JSON.stringify(await audit.json())).toContain(isolatedUser.email);

  await row.getByRole('button', { name: /Ещё действия/ }).click();
  await page.getByRole('menuitem', { name: 'Активировать' }).click();
  await expect(row.getByText('Активен')).toBeVisible();

  // Stage 27.7: scenario S-03 (switching the view: every signed-in person can open the learner area and come back).
  await page.getByRole('button', { name: 'Сменить аккаунт' }).click();
  await expect(page.getByRole('menuitem', { name: 'Админ' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('menuitem', { name: 'Кабинет ученика' }).click();
  await expect(page).toHaveURL(/\/learn/);
  await page.getByRole('button', { name: 'Сменить аккаунт' }).click();
  await expect(page.getByRole('menuitem', { name: 'Кабинет ученика' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('menuitem', { name: 'Админ' }).click();
  await expect(page).toHaveURL(/\/admin/);
});
