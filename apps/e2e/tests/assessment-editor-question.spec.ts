import { expect, test } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 620: a question has no title field, options are rows on the page, types come from one "+ New question" list,
// and an empty question never breaks the preview.
async function open(page: Parameters<typeof openTypedAssessment>[0], locale: 'ru' | 'en' | 'kk' | 'zh' = 'ru') {
  await openTypedAssessment(page, { role: 'admin', locale });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=questions`);
  await expect(page.getByTestId('assessment-editor-questions')).toBeVisible();
}

test('the type list shows every type with a hint and adds a question with two empty options', async ({ page }) => {
  await open(page);
  await page.getByText('+ Новый вопрос', { exact: true }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(10);
  await expect(page.getByRole('menuitem', { name: /^Один вариант/ })).toContainText('Выбрать один верный вариант');
  await page.getByRole('menuitem', { name: /^Один вариант/ }).click();
  const question = page.getByTestId('assessment-editor-questions').locator(':scope > ol > li').nth(1);
  await expect(question.getByLabel('Название вопроса')).toHaveCount(0);
  await expect(question.getByLabel('Текст варианта', { exact: true })).toHaveCount(2);
  await expect(page.getByRole('note').filter({ hasText: 'Введите текст вопроса 2' })).toBeVisible();
});

test('Enter in an option adds the next one and moves the cursor into it', async ({ page }) => {
  await open(page);
  await page.getByText('+ Новый вопрос', { exact: true }).click();
  await page.getByRole('menuitem', { name: /^Несколько вариантов/ }).click();
  const question = page.getByTestId('assessment-editor-questions').locator(':scope > ol > li').nth(1);
  const options = question.getByLabel('Текст варианта', { exact: true });
  await options.first().fill('Каска');
  await options.first().press('Enter');
  await expect(options).toHaveCount(3);
  await expect(options.nth(1)).toBeFocused();
  await page.keyboard.type('Перчатки');
  await expect(options.nth(1)).toHaveValue('Перчатки');
  await question.getByRole('checkbox', { name: 'Верный' }).first().check();
});

test('the title of the outline and the preview follow the text, an empty question does not break the preview', async ({ page }) => {
  await open(page);
  await page.getByText('+ Новый вопрос', { exact: true }).click();
  await page.getByRole('menuitem', { name: /^Один вариант/ }).click();
  const outline = page.getByRole('navigation', { name: 'Содержание' });
  await expect(outline.getByRole('button', { name: /Вопрос 2/ })).toBeVisible();
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  await expect(page.getByText('Укажите название и проверьте настройки.')).toHaveCount(0);
  await expect(page.locator('.learner-quiz__question').first()).toBeVisible();
});

for (const locale of ['ru', 'en', 'kk', 'zh'] as const) test(`question rows and the type list fit every width in ${locale}`, async ({ page }) => {
  await open(page, locale);
  await page.locator('details.assessment-editor-add summary').click();
  await page.locator('details.assessment-editor-add [role="menuitem"]').first().click();
  // The extras of an option are measured too, so they are opened first.
  await page.evaluate(() => document.querySelectorAll('main details.assessment-editor-option__more').forEach((item) => { (item as HTMLDetailsElement).open = true; }));
  for (const width of [360, 768, 1280, 2000]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const outside = await page.evaluate((limit) => Array.from(document.querySelectorAll<HTMLElement>('main *'))
      .filter((element) => element.getClientRects().length && element.getBoundingClientRect().right > limit + 1
        && !element.closest('.admin-table-wrap, nav[class*="tabbar"]'))
      .map((element) => `${element.tagName}.${element.className}`).slice(0, 5), width);
    expect(outside).toEqual([]);
  }
  await page.locator('details.assessment-editor-add summary').click();
  await expect(page.locator('details.assessment-editor-add [role="menuitem"]')).toHaveCount(10);
  await page.setViewportSize({ width: 360, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

// PR 621: rare fields are folded, every type shows a sample that follows the input.
test('points and feedback are folded and the sample follows the options', async ({ page }) => {
  await open(page);
  await page.getByText('+ Новый вопрос', { exact: true }).click();
  await page.getByRole('menuitem', { name: /^Несколько вариантов/ }).click();
  const question = page.getByTestId('assessment-editor-questions').locator(':scope > ol > li').nth(1);
  await expect(question.getByLabel('Баллы', { exact: true })).toBeHidden();
  await question.getByText(/^Дополнительно/).click();
  await expect(question.getByLabel('Баллы', { exact: true })).toBeVisible();
  await expect(question.getByText('Сколько баллов сотрудник получает')).toBeVisible();
  const sample = question.locator('.assessment-editor-sample');
  await expect(sample).toContainText('Так увидит сотрудник');
  await question.getByLabel('Текст варианта', { exact: true }).first().fill('Каска');
  await expect(sample).toContainText('Каска');
});

test('the typed question shows a sample next to its fields and stacks it on a phone', async ({ page }) => {
  await open(page);
  const question = page.getByTestId('assessment-editor-questions').locator(':scope > ol > li').first();
  await question.getByRole('button', { name: 'Редактировать' }).click();
  const sample = question.locator('.assessment-editor-sample');
  await expect(sample).toContainText('Проверить оборудование');
  await page.setViewportSize({ width: 2000, height: 900 });
  const wide = await sample.boundingBox();
  const editor = await question.locator('.assessment-editor-typed__editor').boundingBox();
  expect(wide!.x).toBeGreaterThan(editor!.x + editor!.width - 1);
  await page.setViewportSize({ width: 360, height: 900 });
  const narrow = await sample.boundingBox();
  const editorNarrow = await question.locator('.assessment-editor-typed__editor').boundingBox();
  expect(narrow!.y).toBeGreaterThanOrEqual(editorNarrow!.y + editorNarrow!.height - 1);
});
