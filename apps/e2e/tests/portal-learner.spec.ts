import { expect, test, type Route } from '@playwright/test';

import { courseId, installPortalMocks, lessons, material } from '../fixtures/portal-learner.js';

test.use({ viewport: { width: 1366, height: 900 } });

/** Stage 27.22 (S-80): the learner opens "My courses", finishes both lessons, sees the progress grow and the certificate appear. */
test('portal: a course is finished lesson by lesson and the certificate shows up', async ({ page }) => {
  const fake = await installPortalMocks(page);
  await page.goto('/learn');
  await expect(page.getByRole('link', { name: 'Мой портал' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Общий прогресс' })).toContainText('0%');

  await page.getByRole('link', { name: 'Мои курсы' }).click();
  await expect(page.getByRole('heading', { name: 'Мои курсы', level: 1 })).toBeVisible();
  await expect(page.getByText('Охрана труда на складе').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Продолжить' }).first()).toHaveAttribute('href', new RegExp(courseId));
  await expect(page.getByText('0%').first()).toBeVisible();

  for (const [index, item] of lessons.entries()) {
    await page.goto(`/learn/lessons/${item.id}`);
    await expect(page.getByRole('heading', { name: item.title, level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Завершить урок' }).click();
    // The side list of a later lesson already shows "Урок завершён" for the earlier one, so wait for THIS lesson's own button to change.
    await expect(page.getByRole('button', { name: 'Урок завершён' })).toBeVisible();
    expect(fake.completedLessons()).toBe(index + 1);
  }

  await page.goto('/learn/courses');
  await expect(page.getByText('100%').first()).toBeVisible();
  await page.getByRole('link', { name: 'Сертификаты' }).click();
  await expect(page.getByRole('heading', { name: 'Сертификаты', level: 1 })).toBeVisible();
  await expect(page.getByText('Охрана труда на складе').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Открыть' })).toHaveCount(1);
  expect(fake.certificates()).toBe(1);
});

/** Stage 27.22 (S-81): unread notices are marked, "Mark all as read" clears them and the bell with them. */
test('portal: notifications show the unread notice and mark everything as read', async ({ page }) => {
  const fake = await installPortalMocks(page);
  await page.goto('/learn/notifications');
  await expect(page.getByRole('heading', { name: 'Уведомления', level: 1 })).toBeVisible();
  await expect(page.getByText('Тест сдан').first()).toBeVisible();
  await expect(page.getByText('Не прочитано')).toHaveCount(1);
  await page.getByRole('button', { name: 'Отметить все как прочитанные' }).click();
  await expect(page.getByText('Не прочитано')).toHaveCount(0);
  expect(fake.markedAllRead()).toBe(true);
});

/** Stage 27.22 (S-82): the materials of the learner's courses are listed, searchable and open in a new tab. */
test('portal: a material of the course opens in a new tab and the search narrows the list', async ({ page, context }) => {
  await installPortalMocks(page);
  await page.goto('/learn/materials');
  await expect(page.getByRole('heading', { name: 'Материалы', level: 1 })).toBeVisible();
  const open = page.getByRole('button', { name: new RegExp(material.title) });
  await expect(open).toBeVisible();
  await page.getByRole('searchbox').fill('нет такого');
  await expect(open).toHaveCount(0);
  await page.getByRole('searchbox').fill('положение');
  await expect(open).toBeVisible();
  await context.route(material.url, (route) => route.fulfill({ body: '<title>policy</title>', contentType: 'text/html' }));
  // Plan 28.12: the tile opens a window about the material; it is downloaded or opened from there.
  await open.click();
  const card = page.getByRole('dialog', { name: material.title });
  await expect(card.getByText('Материал для изучения.')).toBeVisible();
  const popup = page.waitForEvent('popup');
  await card.getByRole('button', { name: 'Открыть' }).click();
  expect((await popup).url()).toBe(material.url);
});

/** Stage 27.22 (S-63): "My tests" lists the test, the learner passes it, sees the verdict and the saved attempt moves the card to "Take again". */
test('portal: a test is taken from "My tests", the verdict shows and the attempt is saved', async ({ page }) => {
  await installPortalMocks(page);
  const organizationId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const assessmentId = '44444444-4444-4444-8444-444444444444';
  const questionId = '44444444-4444-4444-8444-444444444445';
  const stamp = '2026-05-01T10:00:00.000Z';
  const options = ['Каску', 'Наушники'].map((text, order) => ({ id: `44444444-4444-4444-8444-44444444440${order}`, text, imageUrl: null, order, questionId }));
  const assessment = { id: assessmentId, organizationId, courseId: null, lessonId: null, title: 'Проверка знаний по охране труда', slug: 'safety-test', status: 'published', mode: 'graded', passingScore: 60,
    timeLimitMinutes: null, availableAfterCourseCompletion: false, maxAttempts: 3, showCorrectAnswers: true, randomizeOrder: false, createdAt: stamp, updatedAt: stamp };
  const question = { id: questionId, organizationId, assessmentId, title: 'Что надевают на складе?', type: 'single_choice', text: null, points: 1, order: 0, options };
  let attempts = 0;
  const saved: string[] = [];
  await page.route('**/api/v1/**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (request.method() === 'GET' && path === '/assessments/standalone/mine') {
      return route.fulfill({ json: [{ assessment, dueAt: null, questionCount: 1, attemptsUsed: attempts, lastCompletedAttemptId: attempts ? 'attempt-63' : null, bestPercentage: attempts ? 100 : null, completed: attempts > 0 }] });
    }
    if (path === `/assessments/${assessmentId}` && request.method() === 'GET') return route.fulfill({ json: assessment });
    if (path === `/assessments/${assessmentId}/quiz`) return route.fulfill({ json: [question] });
    if (path === `/assessments/${assessmentId}/attempts/start`) return route.fulfill({ json: { id: 'attempt-63', status: 'in_progress', startedAt: stamp, questions: [question] } });
    if (path === `/assessments/${assessmentId}/attempts/answer`) return route.fulfill({ json: {} });
    if (path === `/assessments/${assessmentId}/attempts` && request.method() === 'POST') {
      attempts += 1;
      saved.push(path);
      return route.fulfill({ status: 201, json: { id: 'attempt-63' } });
    }
    if (path === '/attempts/attempt-63/result') {
      return route.fulfill({ json: { id: 'attempt-63', organizationId, assessmentId, userId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', status: 'completed', score: 1, maxScore: 1, percentage: 100, passed: true, startedAt: stamp, completedAt: stamp, createdAt: stamp, updatedAt: stamp,
        assessment: { id: assessmentId, title: assessment.title, slug: assessment.slug, mode: 'graded', passingScore: 60, passMessage: null, failMessage: null }, user: { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', email: 'lena@example.invalid', firstName: 'Лена', lastName: 'Учеба' }, answers: [] } });
    }
    return route.fallback();
  });

  await page.goto('/learn/assessments');
  await expect(page.getByRole('heading', { name: 'Мои тесты', level: 1 })).toBeVisible();
  await expect(page.getByText('Не пройден')).toBeVisible();
  await page.getByRole('link', { name: 'Пройти', exact: true }).click();
  await page.getByRole('radio', { name: 'Каску' }).check();
  await page.getByRole('button', { name: 'Отправить ответы' }).click();
  await expect(page.getByText('Зачтено').first()).toBeVisible();
  await expect(page.getByText('Результат: 1 / 1 (100%)')).toBeVisible();
  expect(saved).toHaveLength(1);

  await page.goto('/learn/assessments');
  await expect(page.getByText('Лучший: 100%')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Пройти снова' })).toBeVisible();
});
