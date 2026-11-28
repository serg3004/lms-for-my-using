import { expect, test, type Page } from '@playwright/test';

// PR 571: the report of one attempt of an employee: the numbers, every question as the employee saw it with the right answer
// next to the given one, the PDF, and the link to it from the details of the test analytics.
const assessmentId = '57100000-0000-4000-8000-000000000001';
const attemptId = '57100000-0000-4000-8000-000000000002';
const organizationId = 'org-571';
const pick = ['Каска', 'Телефон', 'Перчатки'].map((text, order) => ({ id: `57100000-0000-4000-8000-00000000010${order}`, text, correct: order !== 1, selected: order < 2 }));
const report = {
  attempt: { id: attemptId, status: 'completed', passed: false, score: 3, maxScore: 5, percentage: 60, startedAt: '2026-11-29T10:00:00Z', completedAt: '2026-11-29T10:20:00Z',
    durationSeconds: 1200, correct: 1, total: 2, passingScore: 80, number: 2, of: 3 },
  assessment: { id: assessmentId, title: 'Охрана труда' },
  employee: { id: 'u-571', name: 'Иванов Иван', email: 'ivanov@example.invalid', department: 'Цех 1' },
  organization: { name: 'ООО «Пример»' }, scoring: 'partial', changedSince: true,
  questions: [
    { id: 'q1', number: 1, type: 'multiple_choice', title: 'Что надеть на работу?', text: null, points: 3, score: 1, status: 'partial', options: pick, rows: [], comment: null },
    { id: 'q2', number: 2, type: 'matching', title: 'Сопоставьте сигналы', text: null, points: 2, score: 2, status: 'correct', options: [], comment: 'Проверено вручную',
      rows: [{ index: 1, label: 'Красный', given: 'Стоп', expected: 'Стоп', right: true }, { index: 2, label: 'Синий', given: null, expected: 'Иди', right: false }] },
  ],
};

async function mock(page: Page, reportStatus = 200) {
  const requests: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    requests.push(`${request.method()} ${path}${url.search}`);
    if (path === '/auth/me') return route.fulfill({ json: { id: 'admin-571', organizationId, email: 'admin@example.invalid', firstName: 'Админ', lastName: 'Отчётов', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === `/attempts/${attemptId}/report`) return reportStatus === 200 ? route.fulfill({ json: report }) : route.fulfill({ status: reportStatus, json: { message: 'Assessment attempt not found' } });
    if (path === `/attempts/${attemptId}/report/pdf`) {
      return route.fulfill({ status: 200, body: '%PDF-1.4\n%%EOF', headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="attempt-report.pdf"' } });
    }
    if (path === '/assessments') return route.fulfill({ json: [{ id: assessmentId, title: 'Охрана труда', mode: 'graded', status: 'published' }] });
    if (path === `/assessments/${assessmentId}`) return route.fulfill({ json: { id: assessmentId, title: 'Охрана труда', mode: 'graded' } });
    if (path === `/assessments/${assessmentId}/analytics`) {
      return route.fulfill({ json: { title: 'Охрана труда', folderId: null, count: 1, passed: 0, places: { course: 0, standalone: 1, longread: 0 }, average: 60, duration: 1200, distribution: [], questions: [],
        dates: [], departments: [], leaders: [], lagging: [], filters: { departments: [], employees: [], groups: [] }, pageSize: 20,
        rows: [{ id: attemptId, name: 'Иванов Иван', department: 'Цех 1', date: '2026-11-29', place: 'standalone', percentage: 60, score: 3, maxScore: 5, passed: false }] } });
    }
    if (path === '/assessment-analytics/layout') return route.fulfill({ json: { cards: [] } });
    return route.fulfill({ json: [] });
  });
  return requests;
}

test('the administrator reads the numbers and every question of an attempt as the employee saw it', async ({ page }) => {
  await mock(page);
  await page.goto(`/admin/assessments/attempts/${attemptId}`);
  const view = page.getByTestId('attempt-report');
  await expect(view).toContainText('Иванов Иван');
  await expect(view).toContainText('2 из 3');
  await expect(view).toContainText('60%');
  await expect(view).toContainText('80%');
  await expect(view).toContainText('3 / 5');
  await expect(view).toContainText('20 мин 0 с');
  await expect(view).toContainText('частичный балл');
  await expect(page.getByTestId('attempt-report-correct')).toHaveText('Верных ответов: 1 из 2');
  await expect(view.getByRole('note')).toContainText('После этой попытки тест изменили');
  await expect(view.getByRole('heading', { name: '1. Что надеть на работу?' })).toBeVisible();
  await expect(view).toContainText('Частично · 1 из 3 б.');
  const phone = view.getByRole('listitem').filter({ hasText: 'Телефон' });
  await expect(phone).toContainText('Ответ сотрудника');
  await expect(phone).not.toContainText('Верный');
  await expect(view.getByRole('listitem').filter({ hasText: 'Перчатки' })).toContainText('Верный');
  await expect(view.getByRole('listitem').filter({ hasText: 'Перчатки' })).not.toContainText('Ответ сотрудника');
  const row = view.getByRole('row').filter({ hasText: 'Синий' });
  await expect(row).toContainText('нет ответа');
  await expect(row).toContainText('Иди');
  await expect(view).toContainText('Комментарий проверяющего: Проверено вручную');
});

test('the report is saved as a PDF in the language of the page', async ({ page }) => {
  const requests = await mock(page);
  await page.goto(`/admin/assessments/attempts/${attemptId}`);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Сохранить в PDF' }).click();
  expect((await download).suggestedFilename()).toBe('attempt-report.pdf');
  expect(requests.some((request) => /^GET \/attempts\/.+\/report\/pdf\?locale=ru$/.test(request))).toBe(true);
});

test('an attempt the viewer may not read shows a plain message, not the report', async ({ page }) => {
  await mock(page, 404);
  await page.goto(`/admin/assessments/attempts/${attemptId}`);
  await expect(page.getByText('Отчёт не найден или недоступен для вас.')).toBeVisible();
  await expect(page.getByTestId('attempt-report')).toHaveCount(0);
});

test('the details of the test analytics link every attempt to its report', async ({ page }) => {
  await mock(page);
  await page.goto(`/admin/assessments/analytics/${assessmentId}`);
  await page.getByRole('link', { name: 'Отчёт по попытке: Иванов Иван' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/assessments/attempts/${attemptId}$`));
  await expect(page.getByTestId('attempt-report')).toBeVisible();
});
