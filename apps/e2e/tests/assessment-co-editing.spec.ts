import { expect, test, type Page } from '@playwright/test';

// PR 542: the soft co-editing of a test: who else has it open, a rejected save with "Load changes", and the co-authors the author names.
const assessmentId = '54200000-0000-4000-8000-000000000001';
const questionId = '54200000-0000-4000-8000-000000000002';
const organizationId = 'org-542';
const colleague = { id: '54200000-0000-4000-8000-0000000000c1', name: 'Петрова Ирина' };
const base = { id: assessmentId, organizationId, courseId: null, lessonId: null, title: 'Охрана труда', slug: 'safety', status: 'draft', mode: 'graded',
  passingScore: 70, timeLimitMinutes: null, availableAfterCourseCompletion: false, maxAttempts: 3, showCorrectAnswers: false, randomizeOrder: false, createdAt: '2026-11-29T00:00:00Z' };
const question = { id: questionId, organizationId, assessmentId, title: 'Что делать при пожаре?', type: 'single_choice', text: null, points: 1, order: 0, imageUrl: null, scoringMode: 'all_or_nothing', definition: null, material: null,
  options: [0, 1].map((order) => ({ id: `54200000-0000-4000-8000-00000000010${order}`, text: `Вариант ${order + 1}`, imageUrl: null, order, questionId, isCorrect: order === 0 })) };

async function mock(page: Page, options: { editors?: unknown[]; reject?: boolean; owner?: boolean } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  let revision = '2026-11-29T08:00:00Z';
  let coAuthors: { id: string; name: string }[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    if (path === '/auth/me') return route.fulfill({ json: { id: 'user-542', organizationId, email: 'author@example.invalid', firstName: 'Ольга', lastName: 'Автор', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (method !== 'GET') calls.push({ method, path, body: request.postData() ? request.postDataJSON() as unknown : null });
    if (path.endsWith('/editor/presence')) return route.fulfill({ json: { editors: options.editors ?? [] } });
    if (path.endsWith('/co-authors')) {
      if (options.owner === false) return route.fulfill({ status: 403, json: { message: 'Forbidden' } });
      if (method === 'PUT') { coAuthors = [colleague]; }
      return route.fulfill({ json: { users: coAuthors } });
    }
    if (path.endsWith('/share-candidates')) return route.fulfill({ json: [colleague] });
    if (path === `/assessments/${assessmentId}/editor` && method === 'PATCH') {
      if (options.reject) return route.fulfill({ status: 409, json: { message: 'Assessment was changed by another editor' } });
      revision = '2026-11-29T09:00:00Z';
      return route.fulfill({ json: { updatedAt: revision, status: 'draft' } });
    }
    if (path === `/assessments/${assessmentId}/editor`) return route.fulfill({ json: { assessment: { ...base, updatedAt: revision, title: options.reject ? 'Охрана труда (правка коллеги)' : base.title }, questions: [question], draft: null, placements: [], assignments: [], hasAttempts: false } });
    if (path === `/assessments/${assessmentId}`) return route.fulfill({ json: { ...base, updatedAt: revision } });
    if (path === '/courses') return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 200 } });
    return route.fulfill({ json: [] });
  });
  return calls;
}

test('the author is warned that a colleague has the test open, and the heartbeat and the leave are sent', async ({ page }) => {
  const calls = await mock(page, { editors: [{ userId: colleague.id, name: colleague.name, lastSeenAt: '2026-11-29T08:00:00Z' }] });
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=questions`);
  await expect(page.getByTestId('editor-presence')).toContainText('Сейчас этот тест открыт на правку: Петрова Ирина');
  expect(calls.some((call) => call.method === 'POST' && call.path === `/assessments/${assessmentId}/editor/presence`)).toBe(true);
  await page.goto('/admin/assessments');
  await expect.poll(() => calls.some((call) => call.method === 'DELETE' && call.path === `/assessments/${assessmentId}/editor/presence`)).toBe(true);
});

test('there is no warning when nobody else has the test open', async ({ page }) => {
  await mock(page);
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=questions`);
  // PR 627: as in the mockup the card shows "Вопрос 1"; the title of the question is in the contents.
  await expect(page.getByRole('navigation', { name: 'Содержание' }).getByRole('button', { name: /Что делать при пожаре/ })).toBeVisible();
  await expect(page.getByTestId('assessment-editor-questions').getByRole('heading', { name: 'Вопрос 1' })).toBeVisible();
  await expect(page.getByTestId('editor-presence')).toHaveCount(0);
});

test('a save rejected because a colleague saved first keeps the author’s work on screen and offers to load the changes', async ({ page }) => {
  await mock(page, { reject: true });
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=main`);
  const title = page.locator('#assessment-editor-title');
  await title.fill('Моя новая версия названия');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByRole('alert')).toContainText('Тест изменился');
  await expect(title).toHaveValue('Моя новая версия названия');
  await page.getByRole('button', { name: 'Загрузить изменения' }).click();
  await expect(page.locator('#assessment-editor-title')).toHaveValue('Охрана труда (правка коллеги)');
  await expect(page.getByRole('button', { name: 'Загрузить изменения' })).toHaveCount(0);
});

test('the author names a co-author, and a non-owner does not see the section', async ({ page }) => {
  const calls = await mock(page);
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=settings`);
  const section = page.getByRole('group', { name: 'Соавторы теста' });
  await section.getByLabel('Найти преподавателя по имени').fill('Пет');
  await section.getByRole('button', { name: '+ Петрова Ирина' }).click();
  await section.getByRole('button', { name: 'Сохранить соавторов' }).click();
  await expect(section.getByRole('status')).toContainText('Соавторы сохранены');
  expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ userIds: [colleague.id] });
});

test('a co-author who is not the owner sees no co-author section and the page fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await mock(page, { owner: false });
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=main`);
  await expect(page.locator('#assessment-editor-title')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Соавторы теста' })).toHaveCount(0);
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=settings`);
  await expect(page.getByRole('heading', { name: 'Основные' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Соавторы теста' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
