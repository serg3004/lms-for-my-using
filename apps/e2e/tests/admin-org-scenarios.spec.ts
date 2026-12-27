import type { APIRequestContext } from '@playwright/test';

import { expect, test } from '../fixtures/isolated-test.js';

// Stage 27.8, scenarios S-33 and S-35 of admin-app/SCENARIOS.md, on the real API:
//  S-33  a course with a term is added to a position on its card and given to the people who hold the position.
//        (That the course reaches the person's learning targets with the due date
//        counted from the move is proved in apps/api/src/integration/org-insights.database.spec.ts.)
//  S-35  two people are moved to another department in one go from the organization screen; they stand in the new
//        department and the history of each keeps the old row closed.
const API = 'http://127.0.0.1:3000/api/v1';

async function adminToken(request: APIRequestContext) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const login = await request.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' } });
    const body = await login.json();
    const session = body.data ?? body;
    if (session?.accessToken) return { token: session.accessToken as string, organizationId: session.user.organizationId as string };
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  throw new Error('admin sign-in was refused five times');
}

test('S-33 and S-35: position requirement and bulk transfer of people', async ({ page }, testInfo) => {
  // One sign-in only (the demo account allows five a minute, shared with the other specs): the page and its request share the session.
  const request = page.request;
  test.setTimeout(240_000);
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const { token, organizationId } = await adminToken(request);
  const headers = { Authorization: `Bearer ${token}` };
  const post = async (path: string, data: unknown) => {
    const response = await request.post(`${API}${path}`, { headers, data });
    expect(response.ok(), `${path} ${response.status()}`).toBeTruthy();
    const body = await response.json();
    return (body.data ?? body) as { id: string };
  };

  const positionTitle = `Cashier ${suffix}`;
  const position = await post('/positions', { organizationId, code: `CASH-${suffix}`.slice(0, 40), title: positionTitle });
  const fromName = `Old shop ${suffix}`;
  const toName = `New shop ${suffix}`;
  const from = await post('/departments', { organizationId, name: fromName });
  const to = await post('/departments', { organizationId, name: toName });
  const people: string[] = [];
  for (const label of ['One', 'Two']) {
    const user = await post('/users', { organizationId, email: `scn-${label.toLowerCase()}-${suffix}@example.invalid`, password: 'Scenario12345!', firstName: `Mover${label}`, lastName: suffix.replace(/[^0-9a-z]/gi, ''), status: 'active' });
    await post('/department-memberships', { organizationId, departmentId: from.id, userId: user.id, isPrimary: true, positionId: position.id });
    people.push(user.id);
  }

  // S-33: the course is chosen on the card of the position, with a term.
  await page.goto('/admin/positions');
  const card = page.getByRole('article', { name: positionTitle });
  await card.getByRole('button', { name: 'Изменить курсы' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByRole('checkbox').first().check();
  await dialog.getByText('Дополнительно', { exact: true }).click();
  await dialog.getByPlaceholder('Срок, дней').fill('14');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).not.toBeVisible();
  const created = await request.get(`${API}/position-courses?positionId=${position.id}`, { headers });
  const list = (await created.json()) as { data?: unknown[] } | unknown[];
  expect(Array.isArray(list) ? list : (list.data ?? [])).toEqual([expect.objectContaining({ dueDays: 14 })]);
  // «Применить к сотрудникам» assigns the course to both people who hold the position.
  await card.getByRole('button', { name: 'Применить к сотрудникам' }).click();
  await expect(page.getByText(/Назначено курсов: \d+|Все курсы уже назначены/)).toBeVisible();

  // S-35: both people move at once from the organization screen.
  await page.goto('/admin/departments');
  await page.getByRole('button', { name: 'Перенести сотрудников' }).click();
  const transfer = page.locator('dialog[open]').filter({ hasText: 'Перенос сотрудников' });
  await transfer.getByLabel('Куда перенести').selectOption(to.id);
  await transfer.getByLabel('Найти сотрудника').fill(suffix.replace(/[^0-9a-z]/gi, ''));
  await transfer.getByRole('checkbox', { name: /MoverOne/ }).check();
  await transfer.getByRole('checkbox', { name: /MoverTwo/ }).check();
  await transfer.getByRole('button', { name: 'Перенести' }).click();
  await expect(transfer).not.toBeVisible();

  const inNew = await (await request.get(`${API}/departments/${to.id}/users`, { headers })).json();
  const rows = (inNew.data ?? inNew) as { items?: Array<{ userId: string }> } | Array<{ userId: string }>;
  const ids = (Array.isArray(rows) ? rows : (rows.items ?? [])).map((row) => row.userId);
  expect(ids).toEqual(expect.arrayContaining(people));
  for (const userId of people) {
    const history = await (await request.get(`${API}/users/${userId}/department-memberships`, { headers })).json();
    const items = (history.data ?? history) as Array<{ departmentId: string; effectiveTo: string | null }>;
    expect(items.find((row) => row.departmentId === from.id)?.effectiveTo).not.toBeNull();
    expect(items.find((row) => row.departmentId === to.id)?.effectiveTo).toBeNull();
  }
});
