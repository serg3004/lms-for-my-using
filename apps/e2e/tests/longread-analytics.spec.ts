import { expect, test } from '@playwright/test';

const id = '55300000-0000-4000-8000-000000000001';
const summary = (readers: number, completed: number) => ({ readers, completed, inProgress: readers - completed - 1, notStarted: 1, completionPercent: Math.round((completed / readers) * 100), averageProgress: 50, medianSecondsToFinish: 900 });
const place = { standalone: { key: 'standalone', kind: 'standalone', title: null, ...summary(4, 1) }, course: { key: 'course-1', kind: 'course', title: 'Онбординг', ...summary(6, 3) } };
const reader = (name: string, status: string, courseTitle: string | null) => ({ userId: name, name, department: 'Продажи', place: courseTitle ? { courseId: 'course-1', title: courseTitle } : null, status, percent: status === 'completed' ? 100 : 40, chapter: 'a', startedAt: null, updatedAt: '2030-01-02T10:00:00.000Z', completedAt: null });

// PR 553: analytics of a longread by place, the list of who reads it and the Excel export.
test('PR 553: the administrator switches the reading place, sees who reads and exports the file, without horizontal scroll at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const requests: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'admin', organizationId: 'org', email: 'admin@example.invalid', firstName: 'Админ', lastName: 'Админов', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === `/longreads/${id}/analytics/export`) { requests.push(`export ${url.searchParams.get('place')} ${url.searchParams.get('locale')}`); return route.fulfill({ body: 'xlsx', headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="longread-analytics.xlsx"', 'access-control-expose-headers': 'content-disposition' } }); }
    if (path === `/longreads/${id}/analytics`) {
      const selected = url.searchParams.get('place') ?? 'all';
      requests.push(`analytics ${selected}`);
      const onlyCourse = selected === 'course-1';
      return route.fulfill({ json: {
        longread: { id, title: 'Безопасная работа' }, place: selected, places: [place.standalone, place.course],
        summary: onlyCourse ? summary(6, 3) : summary(10, 4),
        chapters: [{ anchor: 'a', title: 'Вводная глава', entered: 9, completed: 7, medianSeconds: 180 }],
        exercises: [{ assessmentId: 'q1', title: 'Проверка знаний', attempts: 8, people: 5, passed: 4, averagePercent: 76 }],
        readers: { total: 1, page: 1, perPage: 25, items: [onlyCourse ? reader('Петров Пётр', 'completed', 'Онбординг') : reader('Иванова Анна', 'in_progress', null)] },
      } });
    }
    return route.fulfill({ status: 404, json: { message: 'Unknown synthetic route' } });
  });
  await page.goto(`/admin/longreads/${id}/analytics`);
  await expect(page.getByRole('heading', { name: 'Аналитика лонгрида' })).toBeVisible();
  await expect(page.getByText('Иванова Анна').first()).toBeAttached();
  await page.getByLabel('Место чтения').selectOption('course-1');
  await expect(page.getByText('Петров Пётр').first()).toBeAttached();
  expect(requests).toContain('analytics course-1');
  await page.getByRole('button', { name: 'Выгрузить в Excel', exact: true }).click();
  await expect.poll(() => requests.some((item) => item.startsWith('export course-1 ru'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// PR 641: the analytics as in the mockup: search and status of readers, pages «N of M», the reset dialog, the version in the subtitle.
test('PR 641: the administrator narrows the readers by name and status, turns the pages and opens the reset dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const asked: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: { id: 'admin', organizationId: 'org', email: 'admin@example.invalid', firstName: 'Админ', lastName: 'Админов', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === `/longreads/${id}`) return route.fulfill({ json: { id, title: 'Безопасная работа', createdBy: null, draftRevision: 1, published: true, otherCourses: 0, placements: [] } });
    if (path === '/departments' || path === '/users') return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 100 } });
    if (path === `/longreads/${id}/analytics/feedback`) return route.fulfill({ json: { page: 1, perPage: 25, total: 0, items: [] } });
    if (path === `/longreads/${id}/analytics`) {
      const search = url.searchParams.get('search'), status = url.searchParams.get('status'), pageNumber = Number(url.searchParams.get('page'));
      asked.push(`${search ?? ''}|${status ?? ''}|${pageNumber}`);
      const everyone = search || status ? 1 : 60;
      return route.fulfill({ json: {
        longread: { id, title: 'Безопасная работа', version: 3 }, place: 'all', places: [place.standalone],
        summary: summary(60, 20), grading: { assessmentId: 'a', title: 'Итоговый тест', graded: 6, passed: 4, averagePercent: 85 },
        chapters: [{ anchor: 'a', title: 'Вводная глава', entered: 9, completed: 7, medianSeconds: 180 }], exercises: [],
        engagement: { time: [{ anchor: 'a', title: 'Вводная глава', seconds: 600 }], blocks: [{ id: 'b', chapter: 'Вводная глава', block: 'Карточки', number: 1, interactive: true, opened: 3, clicked: 0, flipped: 9, marker: 0, step: 0, animation: 0, left: 4 }] },
        readers: { total: everyone, page: pageNumber, perPage: 25, items: [reader(search ? 'Иванова Анна' : `Читатель ${pageNumber}`, status ?? 'in_progress', null)] },
      } });
    }
    return route.fulfill({ status: 404, json: { message: 'Unknown synthetic route' } });
  });
  await page.goto(`/admin/longreads/${id}/analytics`);
  await expect(page.getByText('Безопасная работа · версия 3')).toBeVisible();
  await expect(page.getByText('Средняя оценка: Итоговый тест — 85%.')).toBeVisible();
  await expect(page.getByTestId('longread-kpis')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Где задерживаются' })).toBeVisible();
  await expect(page.getByText('Страница 1 из 3')).toBeVisible();
  await page.getByRole('button', { name: /Далее/ }).click();
  await expect(page.getByText('Страница 2 из 3')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Поиск сотрудника' }).fill('Иванова');
  await expect.poll(() => asked.at(-1)).toBe('Иванова||1');
  await expect(page.getByText('Иванова Анна').first()).toBeAttached();
  await page.getByLabel('Статус', { exact: true }).selectOption('completed');
  await expect.poll(() => asked.at(-1)).toBe('Иванова|completed|1');
  await page.getByRole('button', { name: 'Заставить пройти заново' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Заставить пройти заново' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
