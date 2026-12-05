import { expect, test, type Page } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 630: the screens of an employee (taken in the preview of the editor, which shows the same page): points in words,
// the flag outside the options, the navigation beside or under the question, the "waiting for review" card and the list of answers.
const questionId = '38800000-0000-4000-8000-000000000009';
const assessment = { id: typedAssessmentId, organizationId: 'org-388', courseId: 'course-388', title: 'Проверка знаний', slug: 'q', status: 'published', passingScore: 70, timeLimitMinutes: 10, availableAfterCourseCompletion: false, maxAttempts: 1, showCorrectAnswers: false, randomizeOrder: false, createdAt: '2026-10-31T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z' };
const manual = { id: questionId, organizationId: 'org-388', assessmentId: typedAssessmentId, title: 'Объясните решение', type: 'short_answer', text: 'Объясните решение', points: 5, order: 0, options: [], imageUrl: null, scoringMode: 'all_or_nothing', definition: { type: 'short_answer', manualReview: true, acceptedAnswers: [], caseSensitive: false, whitespace: 'trim' } };

async function openTaking(page: Page, locale: 'ru' | 'en' | 'kk' | 'zh', width: number) {
  await page.setViewportSize({ width, height: 900 });
  await openTypedAssessment(page, { role: 'admin', locale });
  await page.route(`**/api/v1/assessments/${typedAssessmentId}/editor`, (route) => route.fulfill({ json: { assessment, questions: [manual], draft: null, hasAttempts: false, placements: [], assignments: [] } }));
  await page.route(`**/api/v1/assessments/${typedAssessmentId}/editor/preview`, (route) => route.fulfill({ json: [{ questionId, response: { type: 'short_answer', text: 'Моё объяснение' }, isCorrect: false, score: 0, reviewPending: true }] }));
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=preview`);
  await page.locator('.assessment-preview').getByRole('button').first().waitFor();
  await page.getByRole('button', { name: { ru: 'Предпросмотр с начала', en: 'Preview from the beginning', kk: 'Басынан бастап алдын ала қарау', zh: '从头开始预览' }[locale] }).first().click();
  await expect(page.locator('.learner-quiz__question')).toBeVisible();
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('points are in words, the flag is in the header and does not touch the answer field', async ({ page }) => {
  await openTaking(page, 'ru', 1366);
  const question = page.locator('.learner-quiz__question');
  await expect(question.locator('.learner-quiz__question-points')).toHaveText('5 баллов');
  await expect(page.locator('.learner-quiz')).not.toContainText(/\bpt\b/);
  const flag = await question.getByRole('button', { name: 'Отметить, чтобы вернуться' }).boundingBox();
  const field = await question.getByRole('textbox', { name: 'Короткий ответ' }).boundingBox();
  expect(flag!.y + flag!.height).toBeLessThanOrEqual(field!.y);
});

test('the navigation stands beside the question on a wide screen and under it on a narrow one, without overlap', async ({ page }) => {
  for (const width of [1280, 2000, 768, 360]) {
    await openTaking(page, 'ru', width);
    const form = await page.locator('.learner-quiz__form').boundingBox();
    const nav = await page.locator('#assessment-question-navigator').boundingBox();
    if (width >= 1280) {
      expect(nav!.x, `beside at ${width}`).toBeGreaterThanOrEqual(form!.x + form!.width - 1);
      expect(form!.width, `the question uses the width at ${width}`).toBeGreaterThan(width > 1500 ? 900 : 600);
    } else {
      expect(nav!.y, `under at ${width}`).toBeGreaterThanOrEqual(form!.y + form!.height - 1);
    }
    expect(await noSideScroll(page), `no sideways scroll at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('while a person still grades an answer the card says so and the list shows what waits', async ({ page }) => {
  await openTaking(page, 'ru', 1366);
  await page.getByRole('textbox', { name: 'Короткий ответ' }).fill('Моё объяснение');
  await page.getByRole('button', { name: 'Отправить ответы', exact: true }).click();
  const card = page.locator('.attempt-summary');
  await expect(card.getByText('Ожидает проверки', { exact: true })).toBeVisible();
  await expect(card).not.toContainText('не сдан');
  await expect(card.getByText('Баллы автоматически')).toBeVisible();
  await expect(card.getByText('Ждут проверки')).toBeVisible();
  await expect(card.getByText('1 вопрос', { exact: true })).toBeVisible();
  const list = page.locator('.attempt-answers');
  await expect(list.getByText('ждёт проверки', { exact: true })).toBeVisible();
  await expect(list).toContainText('Моё объяснение');
});

for (const [locale, pending, points] of [['en', 'Pending review', '5 points'], ['kk', 'Тексеруді күтуде', '5 балл'], ['zh', '等待审核', '5 分']] as const) {
  test(`the screens of an employee are translated, ${locale}`, async ({ page }) => {
    await openTaking(page, locale, 1366);
    await expect(page.locator('.learner-quiz__question-points')).toHaveText(points);
    await page.locator('.learner-quiz__question textarea').fill('x');
    await page.locator('.learner-quiz__form button[type="submit"]').click();
    await expect(page.locator('.attempt-summary').getByText(pending, { exact: true })).toBeVisible();
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  });
}

// PR 632: a test without questions shows what to do instead of an empty frame.
test('the preview of a test without questions explains it and leads to the questions', async ({ page }) => {
  await openTypedAssessment(page, { role: 'admin' });
  await page.route(`**/api/v1/assessments/${typedAssessmentId}/editor`, (route) => route.fulfill({ json: { assessment, questions: [], draft: null, hasAttempts: false, placements: [], assignments: [] } }));
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=preview`);
  const empty = page.locator('.assessment-preview__empty');
  await expect(empty.getByText('В тесте пока нет вопросов')).toBeVisible();
  await empty.getByRole('button', { name: 'Добавить вопрос' }).click();
  await expect(page.getByTestId('assessment-editor-questions')).toBeVisible();
});
