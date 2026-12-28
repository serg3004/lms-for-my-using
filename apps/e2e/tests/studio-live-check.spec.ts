import { AxeBuilder } from '@axe-core/playwright';
import { expect, request as playwrightRequest, test } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

const API = 'http://127.0.0.1:3000/api/v1';

/** A published sheet of the test's own, so that no earlier check of the demo data stands in the way. */
async function publishedSheet(title: string) {
  const api = await playwrightRequest.newContext();
  const credentials = { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' };
  let login = await api.post(`${API}/auth/login`, { data: credentials });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: credentials });
  }
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const created = await api.post(`${API}/checklists`, { headers, data: { organizationId: session.user.organizationId, title } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = ((await created.json()).data ?? await created.json()) as { id: string };
  for (const text of ['Рабочее место убрано', 'Выходы свободны']) {
    const item = await api.post(`${API}/checklists/${id}/items`, { headers, data: { text, points: 10, isRequired: true, photoRequired: false } });
    expect(item.ok(), await item.text()).toBeTruthy();
  }
  const published = await api.patch(`${API}/checklists/${id}`, { headers, data: { status: 'published' } });
  expect(published.ok(), await published.text()).toBeTruthy();
  await api.dispose();
}

/** Stage 28.11: «Сессия проверки» runs a published checklist right away; the head of the studio switches between the three kinds. */
test('a check is run from «Сессия проверки» and finished', async ({ page }) => {
  test.setTimeout(150_000);
  const title = `E2E проверка ${Date.now()}`;
  await publishedSheet(title);
  await loginAsDemoAdmin(page);
  await page.goto('/admin/checklists/live');
  await page.getByRole('combobox', { name: 'Чек-лист' }).selectOption({ label: title });
  const sheet = page.getByRole('region', { name: title });
  const items = sheet.getByRole('listitem');
  await expect(items).toHaveCount(2);
  // Cards show one criterion at a time; the list brings both back.
  await sheet.getByRole('button', { name: 'Карточки' }).click();
  await expect(items).toHaveCount(1);
  await expect(sheet.getByText('Карточка 1 из 2')).toBeVisible();
  await sheet.getByRole('button', { name: 'Дальше' }).click();
  await expect(sheet.getByText('Карточка 2 из 2')).toBeVisible();
  await sheet.getByRole('button', { name: 'Список' }).click();
  await expect(items).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const yes = items.nth(index).getByRole('button', { name: 'Да', exact: true });
    await yes.click();
    await expect(yes).toHaveAttribute('aria-pressed', 'true');
    await expect(yes).toBeEnabled();
  }
  const scan = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await sheet.getByRole('button', { name: 'Завершить проверку' }).click();
  await expect(sheet.getByRole('status')).toContainText('Проверка завершена');
  // A sheet without a review is closed at once: the next check starts from a clean sheet.
  await expect(items.first().getByRole('button', { name: 'Да', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('link', { name: 'Запланированные сессии' })).toHaveAttribute('href', '/admin/checklists/sessions');
});
