import { expect, test } from '../fixtures/isolated-test.js';

// Stage 27.9, scenario S-34 of admin-app/SCENARIOS.md on the real API: the administrator makes the rule
// «Кассиру при переводе», a person is transferred, the course is assigned once with a term, and the log shows it.
const API = 'http://127.0.0.1:3000/api/v1';

test('S-34: a rule assigns a course on a transfer and does not repeat', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const request = page.request;
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;

  // One sign-in only: the demo account allows five a minute, shared with the other specs.
  let session: { user: { organizationId: string }; accessToken: string } | undefined;
  for (let attempt = 0; attempt < 5 && !session?.user; attempt += 1) {
    const login = await request.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' } });
    const body = await login.json();
    session = body.data ?? body;
    if (!session?.user) await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  if (!session?.user) throw new Error('admin sign-in was refused five times');
  const organizationId = session.user.organizationId;
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const post = async (path: string, data?: unknown) => {
    const response = await request.post(`${API}${path}`, { headers, ...(data === undefined ? {} : { data }) });
    expect(response.ok(), `${path} ${response.status()}`).toBeTruthy();
    const body = await response.json();
    return (body.data ?? body) as { id: string };
  };

  const courses = await (await request.get(`${API}/courses?pageSize=100`, { headers })).json();
  const published = ((courses.data ?? courses).items as Array<{ id: string; title: string; status: string }>).find((course) => course.status === 'published');
  if (!published) throw new Error('the demo organization has no published course');

  const shopName = `Rule shop ${suffix}`;
  const shop = await post('/departments', { organizationId, name: shopName });
  const away = await post('/departments', { organizationId, name: `Rule away ${suffix}` });
  const position = await post('/positions', { organizationId, code: `RCASH-${suffix}`.slice(0, 40), title: `Rule cashier ${suffix}` });
  const user = await post('/users', { organizationId, email: `rule-${suffix}@example.invalid`, password: 'Scenario12345!', firstName: 'Ruled', lastName: suffix.replace(/[^0-9a-z]/gi, ''), status: 'active', departmentId: away.id });

  // The rule is made in the screen.
  const ruleName = `Cashier on transfer ${suffix}`;
  await page.goto('/admin/assignment-rules');
  await page.getByRole('button', { name: /Новое правило/ }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Название').fill(ruleName);
  await dialog.getByLabel('Когда срабатывает').selectOption('move');
  await dialog.getByLabel('Срок на прохождение, дней').fill('10');
  await dialog.getByRole('combobox', { name: 'Подразделение', exact: true }).selectOption(shop.id);
  await dialog.getByRole('combobox', { name: 'Должность', exact: true }).selectOption(position.id);
  await dialog.getByRole('checkbox', { name: published.title, exact: true }).check();
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).not.toBeVisible();
  const row = page.getByRole('row').filter({ hasText: ruleName });
  await expect(row).toBeVisible();
  await expect(row.getByText('Охвачено: 0')).toHaveCount(0);
  await expect(row.getByRole('switch', { name: `Включено: ${ruleName}` })).toBeChecked();

  // The person is transferred: the course appears, once.
  await post(`/users/${user.id}/department-transfer`, { departmentId: shop.id, positionId: position.id });
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: ruleName }).getByText('Охвачено: 1')).toBeVisible();

  const assignments = await (await request.get(`${API}/assignments?userId=${user.id}&pageSize=100`, { headers })).json();
  const mine = ((assignments.data ?? assignments).items as Array<{ courseId: string; userId: string | null; source?: string }>).filter((item) => item.courseId === published.id && item.userId === user.id);
  expect(mine).toHaveLength(1);

  // A manual run does not duplicate and goes to the log.
  await page.getByRole('button', { name: 'Применить сейчас' }).click();
  await expect(page.getByText(/Назначено: \d+, отменено: \d+\./).first()).toBeVisible();
  const again = await (await request.get(`${API}/assignments?userId=${user.id}&pageSize=100`, { headers })).json();
  expect(((again.data ?? again).items as Array<{ courseId: string; userId: string | null }>).filter((item) => item.courseId === published.id && item.userId === user.id)).toHaveLength(1);
  await expect(page.getByText('Вручную').first()).toBeVisible();
  await expect(page.getByText('Перевод', { exact: false }).first()).toBeVisible();
});
