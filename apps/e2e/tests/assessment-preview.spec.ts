import { expect, test } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 623: the preview opens in any state of the test, says what is not filled in and links to it, and switches devices.
type Locale = 'ru' | 'en' | 'kk' | 'zh';
const words = {
  ru: { problems: 'Предпросмотр открыт, но не всё заполнено', noText: 'Вопрос 1: нет текста.', fix: 'Исправить', empty: 'Тест без названия', phone: 'Телефон', tablet: 'Планшет', desktop: 'Компьютер' },
  en: { problems: 'The preview is open, but not everything is filled in', noText: 'Question 1: no text.', fix: 'Fix', empty: 'Untitled test', phone: 'Phone', tablet: 'Tablet', desktop: 'Computer' },
  kk: { problems: 'Алдын ала қарау ашық, бірақ бәрі толтырылмаған', noText: '1-сұрақ: мәтін жоқ.', fix: 'Түзету', empty: 'Атаусыз тест', phone: 'Телефон', tablet: 'Планшет', desktop: 'Компьютер' },
  zh: { problems: '预览已打开，但还有内容未填写', noText: '问题 1：没有文字。', fix: '去修改', empty: '未命名测试', phone: '手机', tablet: '平板', desktop: '电脑' },
} as const;

async function open(page: Parameters<typeof openTypedAssessment>[0], locale: Locale = 'ru') {
  await openTypedAssessment(page, { role: 'admin', locale });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=preview`);
  await expect(page.getByRole('group', { name: { ru: 'Устройство', en: 'Device', kk: 'Құрылғы', zh: '设备' }[locale] })).toBeVisible();
}

test('a question without text does not break the preview, the problem links to its card', async ({ page }) => {
  await open(page);
  const problems = page.getByRole('status').filter({ hasText: words.ru.problems });
  await expect(problems).toContainText(words.ru.noText);
  await expect(page.getByText('Текст вопроса не заполнен')).toBeVisible();
  await problems.getByRole('button', { name: words.ru.fix }).first().click();
  await expect(page.getByTestId('assessment-editor-questions')).toBeVisible();
  await expect(page.getByTestId('assessment-editor-questions').getByRole('combobox', { name: 'Тип' })).toBeVisible();
});

test('an empty new test opens the preview and says what is missing', async ({ page }) => {
  await openTypedAssessment(page, { role: 'admin' });
  await page.route(`**/api/v1/assessments/${typedAssessmentId}/editor`, (route) => route.fulfill({ json: {
    assessment: { id: typedAssessmentId, organizationId: 'org-388', courseId: 'course-388', title: '', slug: 'new', status: 'draft', passingScore: 70, timeLimitMinutes: null, availableAfterCourseCompletion: false, maxAttempts: 1, showCorrectAnswers: false, randomizeOrder: false, createdAt: '2026-10-31T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z' },
    questions: [], draft: null, placements: [], assignments: [],
  } }));
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=preview`);
  const problems = page.getByRole('status').filter({ hasText: words.ru.problems });
  await expect(problems).toContainText('Не указано название теста');
  await expect(problems).toContainText('В тесте пока нет вопросов');
  await problems.getByRole('button', { name: words.ru.fix }).first().click();
  await expect(page.getByLabel('Название', { exact: false }).first()).toBeVisible();
});

test('the device switch changes the width of the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page);
  const frame = page.locator('.assessment-preview__frame');
  const widthOf = async () => (await frame.boundingBox())!.width;
  const desktop = await widthOf();
  await page.getByRole('button', { name: words.ru.tablet }).click();
  expect(await widthOf()).toBeCloseTo(768, -1);
  await page.getByRole('button', { name: words.ru.phone }).click();
  expect(await widthOf()).toBeCloseTo(384, -1);
  await page.getByRole('button', { name: words.ru.desktop }).click();
  expect(await widthOf()).toBeCloseTo(desktop, -1);
});

for (const locale of ['ru', 'en', 'kk', 'zh'] as const) {
  test(`the preview tab has no horizontal overflow on any device, ${locale}`, async ({ page }) => {
    for (const width of [360, 768, 1280, 2000]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, locale);
      for (const device of [words[locale].phone, words[locale].tablet, words[locale].desktop]) {
        await page.getByRole('button', { name: device, exact: true }).click();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${locale} ${width} ${device}`).toBeLessThanOrEqual(0);
      }
    }
  });
}
