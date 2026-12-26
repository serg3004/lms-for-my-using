import { expect, test } from '../fixtures/isolated-test.js';
import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

const API = 'http://127.0.0.1:3000/api/v1';

const loginAsAdmin = loginAsDemoAdmin;

// Stage 28.4: scenario S-37 of the reference (the role filter, a saved view of the people list).
test('people: role filter and saved view, blocking, switching the area', async ({ page, isolatedUser: base }) => {
  test.setTimeout(150_000);
  const isolatedUser = { ...base, email: base.email.replace('@', `-${Date.now()}@`) };
  // One sign-in for the whole scenario: the demo administrator may sign in only 5 times a minute.
  await loginAsAdmin(page);
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: 'Пользователи' })).toBeVisible();

  const role = page.getByRole('combobox', { name: 'Роль', exact: true });
  await role.selectOption('admin');
  await expect(role).toHaveValue('admin');
  const rows = page.getByRole('row').filter({ hasText: 'admin@demo.com' });
  await expect(rows.first()).toBeVisible();

  await page.getByRole('button', { name: 'Сохранить текущий вид' }).click();
  const saveView = page.getByRole('dialog', { name: 'Сохранить вид' });
  await saveView.getByLabel('Название').fill('Только администраторы');
  await saveView.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const views = page.getByRole('group', { name: 'Сохранённые виды' });
  await expect(views.getByRole('button', { name: 'Только администраторы', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(role).toHaveValue('');
  await views.getByRole('button', { name: 'Только администраторы', exact: true }).click();
  await expect(role).toHaveValue('admin');
  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(role).toHaveValue('');

  // Stage 27.7: scenario S-32 (a blocked person cannot sign in, the change is in the audit log).
  await page.getByRole('button', { name: 'Добавить пользователя' }).click();
  const dialog = page.getByRole('dialog', { name: 'Добавить пользователя' });
  await dialog.getByLabel('Фамилия').fill('Blocked');
  await dialog.getByLabel('Имя').fill('Person');
  await dialog.getByLabel('Почта', { exact: true }).fill(isolatedUser.email);
  await dialog.getByRole('button', { name: 'Ещё', exact: true }).click();
  await dialog.getByLabel('Пароль (необязательно)').fill('Temporary123!');
  await dialog.getByRole('radio', { name: /^Ученик/ }).click();
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click();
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
  const account = page.getByRole('dialog', { name: 'Сменить аккаунт' });
  await page.getByRole('button', { name: /Demo Admin/ }).click();
  await expect(account.getByText('Сейчас').first()).toBeVisible();
  await account.getByRole('button', { name: 'Войти' }).first().click();
  await expect(page).toHaveURL(/\/learn/);
  await page.getByRole('button', { name: /Demo Admin/ }).click();
  await expect(account.getByText('Сейчас').first()).toBeVisible();
  await account.getByRole('button', { name: 'Войти' }).first().click();
  await expect(page).toHaveURL(/\/admin/);
});
