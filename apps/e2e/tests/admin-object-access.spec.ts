import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

const API = 'http://127.0.0.1:3000/api/v1';

async function signIn(api: APIRequestContext, email: string, password: string) {
  const response = await api.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email, password } });
  const body = await response.json();
  return (body.data ?? body) as { accessToken: string; user: { id: string; organizationId: string } };
}

/** Stage 27.15 (S-60..S-62): a course narrowed to chosen people, notes under it, and its history. */
test('access to an object: a reader opens and cannot change, a stranger does not see it; notes; history', async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const api = await playwrightRequest.newContext();
  const admin = await signIn(api, 'admin@demo.com', 'Demo1234!');
  const authAdmin = { Authorization: `Bearer ${admin.accessToken}` };
  const people = [
    { key: 'reader', email: `acc-reader${stamp}@example.test`, last: `Читатель${stamp}` },
    { key: 'stranger', email: `acc-stranger${stamp}@example.test`, last: `Чужой${stamp}` },
  ];
  const ids: Record<string, string> = {};
  for (const person of people) {
    const made = await api.post(`${API}/users`, { headers: authAdmin, data: { organizationId: admin.user.organizationId, email: person.email, password: 'Access1234!Aa', lastName: person.last, firstName: 'Тест', role: 'instructor' } });
    expect(made.ok()).toBeTruthy();
    const madeBody = await made.json();
    ids[person.key] = ((madeBody.data ?? madeBody) as { id: string }).id;
  }
  const title = `E2E доступ ${stamp}`;
  const created = await api.post(`${API}/courses`, { headers: authAdmin, data: { organizationId: admin.user.organizationId, title, slug: `e2e-access-${stamp}`, status: 'draft' } });
  expect(created.ok()).toBeTruthy();
  const course = ((await created.json()).data ?? await created.json()) as { id: string };
  // Both are instructors of the course, so only the object access tells them apart.
  for (const person of people) expect((await api.post(`${API}/courses/${course.id}/instructors`, { headers: authAdmin, data: { instructorId: ids[person.key] } })).ok()).toBeTruthy();

  // The administrator narrows the course in the window «Доступ к объекту».
  await loginAsDemoAdmin(page);
  await page.goto('/admin/courses');
  await page.getByRole('button', { name: `Действия: ${title}` }).first().click();
  await page.getByRole('menuitem', { name: 'Доступ…' }).click();
  const access = page.getByRole('dialog', { name: 'Доступ к объекту' });
  await expect(access.getByRole('tab', { name: 'Всем с правом на раздел' })).toHaveAttribute('aria-selected', 'true');
  await access.getByRole('tab', { name: 'Только выбранным' }).click();
  await access.getByLabel('Добавить человека').fill(people[0]!.last);
  await access.getByRole('button', { name: new RegExp(people[0]!.last) }).click();
  await access.getByRole('button', { name: 'Готово' }).click();
  await expect(access).toBeHidden();

  // The reader opens the course and does not change it; the stranger does not see it at all.
  const reader = await playwrightRequest.newContext();
  const readerSession = await signIn(reader, people[0]!.email, 'Access1234!Aa');
  const authReader = { Authorization: `Bearer ${readerSession.accessToken}` };
  expect((await reader.get(`${API}/courses/${course.id}`, { headers: authReader })).status()).toBe(200);
  expect((await reader.patch(`${API}/courses/${course.id}`, { headers: authReader, data: { title: 'Чужое имя' } })).status()).toBe(403);
  const stranger = await playwrightRequest.newContext();
  const strangerSession = await signIn(stranger, people[1]!.email, 'Access1234!Aa');
  const authStranger = { Authorization: `Bearer ${strangerSession.accessToken}` };
  expect((await stranger.get(`${API}/courses/${course.id}`, { headers: authStranger })).status()).toBe(404);
  const strangerList = await stranger.get(`${API}/courses?pageSize=100`, { headers: authStranger });
  const items = (((await strangerList.json()).data ?? await strangerList.json()) as { items: Array<{ id: string }> }).items;
  expect(items.some((row) => row.id === course.id)).toBe(false);
  expect((await stranger.get(`${API}/lessons?courseId=${course.id}`, { headers: authStranger })).status()).toBeLessThan(500);

  // Notes under the course: the reader may write, the stranger may not.
  expect((await reader.post(`${API}/object-comments`, { headers: authReader, data: { targetType: 'course', targetId: course.id, body: 'Поправьте второй урок' } })).ok()).toBeTruthy();
  expect((await stranger.post(`${API}/object-comments`, { headers: authStranger, data: { targetType: 'course', targetId: course.id, body: 'Пустите меня' } })).status()).toBe(404);
  await page.getByRole('button', { name: `Действия: ${title}` }).first().click();
  await page.getByRole('menuitem', { name: 'Комментарии' }).click();
  const notes = page.getByRole('dialog', { name: 'Обсуждение' });
  await expect(notes).toContainText('Поправьте второй урок');
  await notes.getByLabel('Новый комментарий').fill('Исправлю до пятницы');
  await notes.getByRole('button', { name: 'Отправить' }).click();
  await expect(notes).toContainText('Исправлю до пятницы');
  await notes.getByRole('button', { name: 'Закрыть' }).first().click();

  // The history of the course: who limited the access and who wrote the notes.
  await page.getByRole('button', { name: `Действия: ${title}` }).first().click();
  await page.getByRole('menuitem', { name: 'История изменений' }).click();
  const history = page.getByRole('dialog', { name: 'История изменений' });
  await expect(history.getByRole('cell', { name: 'Изменил доступ' })).toBeVisible();
  await expect(history.getByRole('cell', { name: 'Написал комментарий' }).first()).toBeVisible();
  await history.getByRole('button', { name: 'Закрыть' }).first().click();

  // Opened again for everybody: the stranger sees the course.
  await page.getByRole('button', { name: `Действия: ${title}` }).first().click();
  await page.getByRole('menuitem', { name: 'Доступ…' }).click();
  await page.getByRole('dialog', { name: 'Доступ к объекту' }).getByRole('tab', { name: 'Всем с правом на раздел' }).click();
  await page.getByRole('dialog', { name: 'Доступ к объекту' }).getByRole('button', { name: 'Готово' }).click();
  await expect.poll(async () => (await stranger.get(`${API}/courses/${course.id}`, { headers: authStranger })).status()).toBe(200);

  await Promise.all([api.dispose(), reader.dispose(), stranger.dispose()]);
});
