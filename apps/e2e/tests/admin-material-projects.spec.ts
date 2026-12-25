import { expect, request as playwrightRequest, test } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

const API = 'http://127.0.0.1:3000/api/v1';

/** A second administrator, made through the API, who will be a reader and then an editor of the project. */
async function makeSecondAdmin(stamp: number) {
  const api = await playwrightRequest.newContext();
  const login = await api.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' } });
  const body = await login.json();
  const session = body.data ?? body;
  const user = { email: `reader${stamp}@example.test`, password: 'Reader1234!Aa', lastName: `Читатель${stamp}`, firstName: 'Тест' };
  const made = await api.post(`${API}/users`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    data: { organizationId: session.user.organizationId, email: user.email, password: user.password, lastName: user.lastName, firstName: user.firstName, role: 'admin' },
  });
  expect(made.ok()).toBeTruthy();
  await api.dispose();
  return user;
}

test('projects of «Учебные материалы»: empty project, folders, trash, existing course, members and deleting', async ({ page }) => {
  test.setTimeout(150_000);
  const name = `E2E проект ${Date.now()}`;
  const panel = page.getByRole('navigation', { name: 'Учебные материалы' });
  const second = await makeSecondAdmin(Date.now());
  await loginAsDemoAdmin(page);
  await page.goto('/admin/material-projects');
  await expect(page.getByRole('heading', { name: 'Учебные материалы', level: 1 })).toBeVisible();

  // S-20: a new project is empty and offers every kind in «Создать».
  await page.getByRole('button', { name: 'Новый проект' }).click();
  const made = page.getByRole('dialog', { name: 'Новый проект' });
  await made.getByLabel('Название проекта').fill(name);
  await made.getByRole('button', { name: 'Создать' }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(page.getByText('Здесь пока пусто')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(0);
  await page.getByRole('button', { name: /^Создать$/ }).first().click();
  for (const kind of ['Папка', 'Курс', 'Траектория обучения', 'Лонгрид', 'Чек-лист', 'Тест', 'Задание', 'Ссылка']) {
    await expect(page.getByRole('menuitem', { name: kind, exact: true })).toBeVisible();
  }
  await page.getByRole('menuitem', { name: 'Папка', exact: true }).click();
  const folderDialog = page.getByRole('dialog', { name: 'Создать: Папка', exact: true });
  await folderDialog.getByLabel('Название').fill('Охрана труда');
  await folderDialog.getByRole('button', { name: 'Создать' }).click();
  await expect(page.getByRole('button', { name: 'Охрана труда', exact: true })).toBeVisible();

  // Inside the folder: a link and a task; the path shows the folder.
  await page.getByRole('button', { name: 'Охрана труда', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Путь по папкам' })).toContainText('Охрана труда');
  await page.getByRole('button', { name: /^Создать$/ }).first().click();
  await page.getByRole('menuitem', { name: 'Ссылка', exact: true }).click();
  const linkDialog = page.getByRole('dialog', { name: 'Создать: Ссылка', exact: true });
  await linkDialog.getByLabel('Название').fill('Памятка');
  await linkDialog.getByLabel('Ссылка', { exact: true }).fill('https://example.com/memo');
  await linkDialog.getByRole('button', { name: 'Создать' }).click();
  await expect(page.getByRole('link', { name: 'Памятка' })).toHaveAttribute('href', 'https://example.com/memo');
  await page.getByRole('button', { name: /^Создать$/ }).first().click();
  await page.getByRole('menuitem', { name: 'Задание', exact: true }).click();
  const taskDialog = page.getByRole('dialog', { name: 'Создать: Задание', exact: true });
  await taskDialog.getByLabel('Название').fill('Пройти инструктаж');
  await taskDialog.getByRole('button', { name: 'Создать' }).click();
  await expect(page.getByRole('cell', { name: 'Пройти инструктаж', exact: true })).toBeVisible();

  // S-22: delete → «Корзина» → «Восстановить» → back in the same folder.
  await page.getByRole('button', { name: 'Действия: Пройти инструктаж' }).click();
  await page.getByRole('menuitem', { name: 'В корзину' }).click();
  await expect(page.getByRole('cell', { name: 'Пройти инструктаж', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Корзина', exact: true }).click();
  const trashRow = page.getByRole('row', { name: /Пройти инструктаж/ }).filter({ hasText: name });
  await expect(trashRow).toBeVisible();
  await trashRow.getByRole('button', { name: 'Восстановить' }).click();
  await expect(page.getByRole('row', { name: /Пройти инструктаж/ }).filter({ hasText: name })).toHaveCount(0);
  await panel.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Охрана труда', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Пройти инструктаж', exact: true })).toBeVisible();

  // S-23: «Добавить существующее» → the project holds a link to a course of the library.
  await panel.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Добавить существующее' }).click();
  const picker = page.getByRole('dialog', { name: 'Добавить существующее' });
  const firstCourse = picker.getByRole('checkbox').first();
  await expect(firstCourse).toBeVisible();
  const courseTitle = (await picker.locator('label.lr-ck span').first().innerText()).trim();
  await firstCourse.check();
  await picker.getByRole('button', { name: 'Добавить выбранное' }).click();
  const courseLink = page.getByRole('link', { name: courseTitle });
  await expect(courseLink).toBeVisible();
  await expect(courseLink).toHaveAttribute('href', /\/admin\/courses\/.+/);

  // S-21: members, roles and access for the organization; then delete the project.
  await page.getByRole('button', { name: 'Действия проекта' }).click();
  const manage = page.getByRole('dialog', { name: 'Управление проектом' });
  await expect(manage.getByText('Владелец проекта').first()).toBeVisible();
  await expect(manage.getByText('только просмотр')).toBeVisible();
  const employee = manage.getByRole('combobox').first();
  await employee.selectOption({ label: `${second.lastName} ${second.firstName}` });
  await manage.getByRole('combobox').nth(1).selectOption('viewer');
  await manage.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(manage.getByText('Участники проекта 2')).toBeVisible();

  // The reader sees the project but not «Создать»; as an editor the person creates records.
  const other = await page.context().browser()!.newContext({ locale: 'ru-RU' });
  const otherPage = await other.newPage();
  await otherPage.goto('/login');
  await otherPage.locator('input[name="organizationId"]').fill('demo-company');
  await otherPage.locator('input[name="email"]').fill(second.email);
  await otherPage.locator('input[name="password"]').fill(second.password);
  await otherPage.locator('button[type="submit"]').click();
  await expect(otherPage).toHaveURL(/\/admin/, { timeout: 15_000 });
  await otherPage.goto('/admin/material-projects');
  await otherPage.getByRole('navigation', { name: 'Учебные материалы' }).getByRole('button', { name: 'Доступные мне' }).click();
  await otherPage.getByRole('button', { name, exact: true }).click();
  await expect(otherPage.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(otherPage.getByRole('button', { name: /^Создать$/ }).first()).toHaveCount(0);
  await expect(otherPage.getByRole('button', { name: 'Добавить существующее' })).toHaveCount(0);
  await manage.getByLabel(`Роль: ${second.lastName} ${second.firstName}`).selectOption('editor');
  await otherPage.reload();
  await expect(otherPage.getByRole('button', { name: /^Создать$/ }).first()).toBeVisible();
  await other.close();
  await manage.getByRole('tab', { name: 'Просмотр всем' }).click();
  await expect(manage.getByRole('tab', { name: 'Просмотр всем' })).toHaveAttribute('aria-selected', 'true');
  await manage.getByRole('button', { name: 'Удалить проект', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Удалить проект?' });
  await confirm.getByRole('button', { name: 'Удалить проект', exact: true }).click();
  await expect(panel.getByRole('button', { name, exact: true })).toHaveCount(0);
});
