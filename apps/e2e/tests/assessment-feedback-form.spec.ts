import { expect, test, type Page } from '@playwright/test';

// PR 544: the feedback form of a test: the author builds it from a template and saves a template of their own, the employee
// answers it after the test, and the report names who answered, apart from the analytics of the test.
const assessmentId = '54400000-0000-4000-8000-000000000001';
const questionId = '54400000-0000-4000-8000-000000000002';
const attemptId = 'attempt-544';
const organizationId = 'org-544';
const rate = '54400000-0000-4000-8000-000000000011';
const clear = '54400000-0000-4000-8000-000000000012';
const comment = '54400000-0000-4000-8000-000000000013';
const options = ['Верно', 'Неверно'].map((text, order) => ({ id: `54400000-0000-4000-8000-00000000010${order}`, text, imageUrl: null, order, questionId }));
const assessment = { id: assessmentId, organizationId, courseId: null, lessonId: null, title: 'Охрана труда', slug: 'safety', status: 'published', mode: 'graded',
  passingScore: 70, timeLimitMinutes: null, availableAfterCourseCompletion: false, maxAttempts: null, showCorrectAnswers: false, randomizeOrder: false, createdAt: '2026-11-29T00:00:00Z', updatedAt: '2026-11-29T00:00:00Z' };
const question = { id: questionId, organizationId, assessmentId, title: 'Каска нужна на стройке', type: 'single_choice', text: null, points: 1, order: 0, options };
const form = { enabled: true, title: 'Расскажите о тесте', thanks: 'Спасибо, это поможет!', required: false, questions: [
  { id: rate, type: 'stars', text: 'Как вам тест?', required: true },
  { id: clear, type: 'yes_no', text: 'Вопросы были понятны?', required: false },
  { id: comment, type: 'text', text: 'Что улучшить?', required: false },
] };
const result = { id: attemptId, organizationId, assessmentId, userId: 'user-544', status: 'completed', score: 1, maxScore: 1, percentage: 100, passed: true,
  startedAt: '2026-11-29T10:00:00Z', completedAt: '2026-11-29T10:01:00Z', createdAt: '2026-11-29T10:00:00Z', updatedAt: '2026-11-29T10:01:00Z',
  assessment: { id: assessmentId, title: assessment.title, slug: 'safety', mode: 'graded', passingScore: 70, passMessage: null, failMessage: null },
  user: { id: 'user-544', email: 'feedback@example.invalid', firstName: 'Анна', lastName: 'Отзывова' }, answers: [] };

async function mock(page: Page, role: 'learner' | 'admin', state: { feedback: unknown; templates: unknown[]; sent: boolean } = { feedback: { ...form, enabled: false, questions: [] }, templates: [], sent: false }) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    if (method !== 'GET') {
      const body = request.postDataJSON() as unknown;
      writes.push({ method, path, body });
      if (path === `/assessments/${assessmentId}/feedback`) { state.feedback = body; return route.fulfill({ json: body }); }
      if (path === '/assessment-feedback-templates') {
        const row = { id: '54400000-0000-4000-8000-000000000021', ...(body as object), createdAt: '2026-11-29T10:00:00Z', updatedAt: '2026-11-29T10:00:00Z' };
        state.templates = [row]; return route.fulfill({ status: 201, json: row });
      }
      if (path === `/attempts/${attemptId}/feedback`) { state.sent = true; return route.fulfill({ status: 201, json: { submitted: true } }); }
      if (path.endsWith('/attempts/start')) return route.fulfill({ json: { id: attemptId, status: 'in_progress', startedAt: '2026-11-29T10:00:00Z', questions: [question] } });
      if (path.endsWith('/attempts/answer')) return route.fulfill({ json: {} });
      if (path.endsWith('/attempts')) return route.fulfill({ status: 201, json: { id: attemptId } });
      return route.fulfill({ json: {} });
    }
    if (path === '/auth/me') return route.fulfill({ json: { id: 'user-544', organizationId, email: 'feedback@example.invalid', firstName: 'Анна', lastName: 'Отзывова', roles: [role], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === `/assessments/${assessmentId}`) return route.fulfill({ json: assessment });
    if (path === `/assessments/${assessmentId}/quiz`) return route.fulfill({ json: [question] });
    if (path === `/assessments/${assessmentId}/feedback`) return route.fulfill({ json: { ...(state.feedback as object), mode: 'graded' } });
    if (path === '/assessment-feedback-templates') return route.fulfill({ json: state.templates });
    if (path === `/attempts/${attemptId}/feedback`) return route.fulfill({ json: { enabled: true, submitted: state.sent, form } });
    if (path === `/attempts/${attemptId}/result`) return route.fulfill({ json: result });
    if (path === `/assessments/${assessmentId}/editor`) return route.fulfill({ json: { assessment, questions: [{ ...question, imageUrl: null, scoringMode: 'all_or_nothing', definition: null,
      options: options.map((option, index) => ({ ...option, isCorrect: index === 0 })) }], draft: null, placements: [], assignments: [], hasAttempts: false } });
    if (path === `/assessments/${assessmentId}/feedback-report`) return route.fulfill({ json: {
      assessment: { id: assessmentId, title: assessment.title }, enabled: true, respondents: 2, average: 4.5,
      questions: [
        { id: rate, type: 'stars', text: 'Как вам тест?', answered: 2, average: 4.5, max: 5, texts: [],
          options: [1, 2, 3, 4, 5].map((value) => ({ key: String(value), label: null, count: value === 4 || value === 5 ? 1 : 0, percent: value === 4 || value === 5 ? 50 : 0 })) },
        { id: comment, type: 'text', text: 'Что улучшить?', answered: 1, average: null, max: null, options: [], texts: [{ attemptId: 'a1', name: 'Отзывова Анна', text: 'Больше примеров' }] },
      ],
      byDate: [{ date: '2026-11-29', count: 2, average: 4.5 }],
      byDepartment: [{ department: 'Продажи', count: 2, average: 4.5 }],
      rows: [
        { attemptId: 'a1', userId: 'u1', name: 'Отзывова Анна', department: 'Продажи', createdAt: '2026-11-29T10:00:00Z', answers: { [rate]: 5, [comment]: 'Больше примеров' } },
        { attemptId: 'a2', userId: 'u2', name: 'Тестов Борис', department: 'Продажи', createdAt: '2026-11-29T11:00:00Z', answers: { [rate]: 4 } },
      ],
    } });
    if (path === '/courses') return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 200 } });
    if (path === '/assessments') return route.fulfill({ json: [assessment] });
    if (path === `/assessments/${assessmentId}/analytics`) return route.fulfill({ json: { title: assessment.title, count: 0, pageSize: 20, places: { course: 0, standalone: 0, longread: 0 }, filters: { departments: [], employees: [], groups: [] }, rows: [], cards: {} } });
    if (path === '/assessment-analytics/layout') return route.fulfill({ json: { cards: [] } });
    return route.fulfill({ json: [] });
  });
  return writes;
}

test('the author builds the form from the starter template, saves it and keeps a template of their own', async ({ page }) => {
  const writes = await mock(page, 'admin');
  await page.goto(`/admin/assessments/${assessmentId}/edit?tab=feedback`);
  await expect(page.getByRole('heading', { name: 'Анкета обратной связи' })).toBeVisible();
  await page.getByRole('button', { name: /Стартовый шаблон/ }).click();
  await expect(page.getByTestId('feedback-question')).toHaveCount(3);
  await page.getByRole('checkbox', { name: 'Показывать анкету после теста' }).check();
  await page.getByRole('button', { name: 'Сохранить анкету' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Анкета сохранена' })).toBeVisible();
  const saved = writes.find(({ method, path }) => method === 'PUT' && path === `/assessments/${assessmentId}/feedback`)!.body as { enabled: boolean; questions: { text: string }[] };
  expect(saved.enabled).toBe(true);
  expect(saved.questions.map(({ text }) => text)).toEqual(['Понятны ли вопросы теста?', 'Насколько сложным был тест?', 'Что стоит улучшить?']);

  await page.getByLabel('Название шаблона').last().fill('После обучения');
  await page.getByRole('button', { name: 'Сохранить как шаблон' }).click();
  await expect(page.getByTestId('feedback-template')).toContainText('После обучения');
  const template = writes.find(({ method, path }) => method === 'POST' && path === '/assessment-feedback-templates')!.body as { name: string; form: { questions: unknown[] } };
  expect(template.name).toBe('После обучения');
  expect(template.form.questions).toHaveLength(3);
});

test('an employee answers the form after the test and the score stays as it was', async ({ page }) => {
  const writes = await mock(page, 'learner');
  await page.goto(`/learn/assessments/${assessmentId}/take`);
  await page.getByRole('radio', { name: 'Верно', exact: true }).check();
  await page.getByRole('button', { name: 'Отправить ответы' }).click();
  const feedback = page.getByTestId('attempt-feedback');
  await expect(feedback).toContainText('Расскажите о тесте');
  await expect(page.getByText('100%', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Ответьте на обязательные вопросы');
  await page.getByRole('button', { name: 'Оценка 4 из 5' }).click();
  await page.getByRole('button', { name: 'Да', exact: true }).click();
  await feedback.getByRole('textbox').fill('Больше примеров');
  await page.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(page.getByTestId('attempt-feedback-sent')).toHaveText('Спасибо, это поможет!');
  const sent = writes.find(({ path }) => path === `/attempts/${attemptId}/feedback`)!.body as { answers: Record<string, unknown> };
  expect(sent.answers).toEqual({ [rate]: 4, [clear]: true, [comment]: 'Больше примеров' });
});

test('a form that may be skipped can be skipped, and a sent one is not offered again from the attempt page', async ({ page }) => {
  await mock(page, 'learner');
  await page.goto(`/learn/attempts/${attemptId}`);
  await expect(page.getByTestId('attempt-feedback')).toBeVisible();
  await page.getByRole('button', { name: 'Пропустить' }).click();
  await expect(page.getByTestId('attempt-feedback')).toHaveCount(0);
  await mock(page, 'learner', { feedback: form, templates: [], sent: true });
  await page.goto(`/learn/attempts/${attemptId}`);
  await expect(page.getByText('100%', { exact: false }).first()).toBeVisible();
  await expect(page.getByTestId('attempt-feedback')).toHaveCount(0);
});

test('the report of the form names who answered and is apart from the results of the test', async ({ page }) => {
  await mock(page, 'admin');
  await page.goto(`/admin/assessments/analytics/${assessmentId}?view=feedback`);
  const report = page.getByTestId('feedback-report');
  await expect(report).toContainText('2 сотрудника заполнили анкету');
  await expect(report).toContainText('Средняя оценка: 4.5 из 5');
  await expect(report).toContainText('Больше примеров');
  await expect(report).toContainText('Продажи');
  await expect(report).toContainText('не анонимна');
  await expect(page.getByText('Процент сдачи')).toHaveCount(0);
  await report.getByRole('button', { name: 'Открыть анкету Тестов Борис' }).click();
  await expect(report).toContainText('4/5');
  await page.getByRole('button', { name: 'Результаты теста' }).click();
  await expect(page.getByTestId('feedback-report')).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Анкета', exact: true }).click();
  await expect(report).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
