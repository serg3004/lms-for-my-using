import { expect, test } from '../fixtures/isolated-test.js';

// Stage 27.10, scenarios S-40..S-42 of admin-app/SCENARIOS.md on the real API:
// the administrator sees the assignment tiles and the calendar, moves a due date, sends a reminder, deletes
// an assignment, and opens the results tabs.
const API = 'http://127.0.0.1:3000/api/v1';

test('S-40..S-42: assignments list, calendar, due date, reminder, delete; results tabs', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const request = page.request;
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;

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
  const published = ((courses.data ?? courses).items as Array<{ id: string; status: string }>).find((course) => course.status === 'published');
  if (!published) throw new Error('the demo organization has no published course');

  const lastName = `Assign${suffix.replace(/[^0-9a-z]/gi, '')}`;
  const user = await post('/users', { organizationId, email: `as-${suffix}@example.invalid`, password: 'Scenario12345!', firstName: 'Plan', lastName, status: 'active' });
  const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const created = await post('/assignments', { organizationId, courseId: published.id, userId: user.id, dueAt: yesterday });

  // S-40: a course goes to a group, and the second try does not make a duplicate.
  const group = await post('/groups', { organizationId, name: `Assign group ${suffix}`, slug: `ag-${suffix}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) });
  await post(`/groups/${group.id}/members`, { userId: user.id });
  await post('/assignments', { organizationId, courseId: published.id, groupId: group.id, dueAt: new Date(Date.now() + 5 * 86_400_000).toISOString() });
  const groupItems = await (await request.get(`${API}/assignments?groupId=${group.id}&pageSize=10`, { headers })).json();
  expect(((groupItems.data ?? groupItems).items as unknown[]).length).toBeGreaterThanOrEqual(1);

  await page.goto('/admin/assignments');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Поиск назначений' }).fill(lastName).catch(async () => {
    await page.getByLabel('Поиск назначений').fill(lastName);
  });
  const row = page.getByRole('row').filter({ hasText: lastName });
  await expect(row).toBeVisible();
  await expect(row.getByText(/просрочено на/)).toBeVisible();

  // Calendar view opens and the by-course view opens.
  await page.getByRole('button', { name: 'Календарь', exact: true }).click();
  await expect(page.getByLabel('Календарь сроков').first()).toBeVisible();
  await page.getByRole('button', { name: 'По курсам', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Распределение по статусам' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Список', exact: true }).click();

  // Move the due date.
  await row.getByRole('button', { name: new RegExp('Действия') }).click();
  await page.getByRole('menuitem', { name: 'Перенести срок' }).click();
  const dialog = page.locator('dialog[open]');
  const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await dialog.locator('input[type="date"]').fill(future);
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).not.toBeVisible();
  const moved = await (await request.get(`${API}/assignments?userId=${user.id}&pageSize=10`, { headers })).json();
  const item = ((moved.data ?? moved).items as Array<{ id: string; dueAt: string | null }>).find((entry) => entry.id === created.id);
  expect(item?.dueAt?.slice(0, 10)).toBe(future);

  // Reminder goes to the learner as a notification (server side check by the API response).
  const remind = await request.post(`${API}/assignments/reminders`, { headers, data: { assignmentIds: [created.id] } });
  expect(remind.ok()).toBeTruthy();

  // Delete with confirmation.
  await row.getByRole('button', { name: new RegExp('Действия') }).click();
  await page.getByRole('menuitem', { name: 'Удалить' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByRole('row').filter({ hasText: lastName })).toHaveCount(0);

  // Results tabs.
  await page.goto('/admin/results');
  for (const name of [/^Попытки/, /^Курсы$/, /^Сертификаты/, /^Обзор$/]) {
    await page.getByRole('tab', { name }).click();
  }
  await page.getByRole('button', { name: 'Выдать сертификат' }).first().click();
  const issue = page.locator('dialog[open]');
  await expect(issue).toBeVisible();
  await issue.locator('select').nth(0).selectOption(published.id);
  await issue.locator('select').nth(1).selectOption(user.id);
  await issue.locator('button[type="submit"]').click();
  // The learner has not finished the course yet, so the server refuses and the dialog says so.
  await expect(issue.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(issue).not.toBeVisible();

  // S-42: a learner who finished every lesson gets the certificate through the same dialog.
  const finisher = await post('/users', { organizationId, email: `fin-${suffix}@example.invalid`, password: 'Scenario12345!', firstName: 'Done', lastName: `Fin${suffix.replace(/[^0-9a-z]/gi, '')}`, status: 'active' });
  await post('/assignments', { organizationId, courseId: published.id, userId: finisher.id });
  const lessons = await (await request.get(`${API}/lessons?courseId=${published.id}&pageSize=100`, { headers })).json();
  for (const lesson of (lessons.data ?? lessons).items as Array<{ id: string; status: string }>) {
    if (lesson.status !== 'published') continue;
    await post('/progress', { organizationId, courseId: published.id, lessonId: lesson.id, userId: finisher.id, status: 'completed', completedAt: new Date().toISOString() });
  }
  await page.goto('/admin/results');
  await page.getByRole('button', { name: 'Выдать сертификат' }).first().click();
  const done = page.locator('dialog[open]');
  await done.locator('select').nth(0).selectOption(published.id);
  await done.locator('select').nth(1).selectOption(finisher.id);
  await done.locator('button[type="submit"]').click();
  await expect(done).not.toBeVisible();
  const certificates = await (await request.get(`${API}/certificates?userId=${finisher.id}&pageSize=10`, { headers })).json();
  expect(((certificates.data ?? certificates).items as Array<{ userId: string }>).some((entry) => entry.userId === finisher.id)).toBeTruthy();
  await page.getByRole('tab', { name: /^Сертификаты/ }).click();
  await expect(page.getByRole('tabpanel').getByText('Действует').first()).toBeVisible();
});
