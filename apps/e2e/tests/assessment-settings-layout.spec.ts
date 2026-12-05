import { expect, test } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 629: the settings use the page (cards as in the mockup layout, short number fields in pairs, checkboxes with a line of explanation),
// the "Screens and look" sample stays in view, "Where it is used" is a table.
async function open(page: Parameters<typeof openTypedAssessment>[0], tab: string, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await openTypedAssessment(page, { role: 'admin' });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=${tab}`);
}

test('on a wide screen the settings cards fill the row as in the mockup and the short number fields stand in a pair', async ({ page }) => {
  await open(page, 'settings', 1920);
  const cards = page.locator('.assessment-settings__group');
  await expect(cards.first()).toBeVisible();
  const [a, b] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
  expect(b!.x).toBeGreaterThan(a!.x + a!.width - 1);
  // The fields themselves: a long label may wrap to two lines in one environment and not in another, so the boxes of the fields are compared.
  const box = (label: string) => page.getByLabel(label).evaluate((input) => { const { x, y, width } = (input.closest('.admin-field, label, div') ?? input).getBoundingClientRect(); return { x, y, width }; });
  const score = await box('Проходной балл');
  const attempts = await box('Макс. попыток');
  expect(Math.abs(score.y - attempts.y)).toBeLessThan(2);
  expect(attempts.x).toBeGreaterThan(score.x + score.width - 1);
});

test('on a phone and a tablet the settings are one column without sideways scroll', async ({ page }) => {
  for (const width of [360, 768]) {
    await open(page, 'settings', width);
    const cards = page.locator('.assessment-settings__group');
    await expect(cards.first()).toBeVisible();
    const [a, b] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
    expect(Math.abs(a!.x - b!.x)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test('every checkbox of the settings has a line of explanation read with it', async ({ page }) => {
  await open(page, 'settings', 1366);
  const boxes = page.locator('.assessment-settings__group input[type="checkbox"]');
  await expect(boxes.first()).toBeVisible();
  const count = await boxes.count();
  expect(count).toBeGreaterThanOrEqual(4);
  for (let index = 0; index < count; index += 1) {
    const hint = await boxes.nth(index).evaluate((box) => {
      const id = box.getAttribute('aria-describedby');
      return id ? document.getElementById(id)?.textContent?.trim() ?? '' : '';
    });
    expect(hint.length).toBeGreaterThan(10);
  }
});

test('"Screens and look": the sample stays in view while the form scrolls', async ({ page }) => {
  await open(page, 'screens', 1366, 700);
  const sample = page.locator('.assessment-screens__sample');
  await expect(sample).toBeVisible();
  expect(await sample.evaluate((element) => getComputedStyle(element).position)).toBe('sticky');
});

test('"Where it is used" is a table with where, type and due date', async ({ page }) => {
  await open(page, 'usage', 1366);
  await page.route(`**/api/v1/assessments/${typedAssessmentId}/editor`, (route) => route.fulfill({ json: {
    assessment: { id: typedAssessmentId, organizationId: 'org-388', courseId: 'course-388', title: 'Проверка знаний', slug: 'q', status: 'published', passingScore: 70, timeLimitMinutes: 10, availableAfterCourseCompletion: false, maxAttempts: 1, showCorrectAnswers: false, randomizeOrder: false, createdAt: '2026-10-31T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z' },
    questions: [], draft: null, hasAttempts: false,
    placements: [{ id: 'p1', course: { title: 'Новичок в компании' }, lesson: null }],
    assignments: [{ userId: 'u1', user: { firstName: 'Анна', lastName: 'Тест' }, dueAt: '2026-12-20T00:00:00Z' }],
  } }));
  await page.reload();
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Где используется', 'Тип', 'Срок']);
  await expect(table.getByRole('row', { name: /Новичок в компании.*Курс/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Анна Тест.*Назначение/ })).toBeVisible();
});
