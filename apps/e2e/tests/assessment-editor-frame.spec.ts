import { expect, test, type Page } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 619: the frame of the test editor (contents on the left, tabs in working order, save bar at the bottom)
// must fit every width and every language without pushing a field out of its card.
const widths = [360, 768, 1280, 2000];
async function openEditor(page: Page, locale: 'ru' | 'en' | 'kk' | 'zh') {
  await openTypedAssessment(page, { role: 'admin', locale });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=questions`);
  await expect(page.getByTestId('assessment-editor-questions')).toBeVisible();
}

async function expectNothingOverflows(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const outside = await page.evaluate((limit) => Array.from(document.querySelectorAll<HTMLElement>('main *'))
    .filter((element) => element.getClientRects().length && element.getBoundingClientRect().right > limit + 1
      && !element.closest('.admin-table-wrap, nav[class*="tabbar"]'))
    .map((element) => element.tagName + '.' + element.className).slice(0, 5), width);
  expect(outside).toEqual([]);
}

for (const locale of ['ru', 'en', 'kk', 'zh'] as const) test(`editor frame fits every width in ${locale}`, async ({ page }) => {
  await openEditor(page, locale);
  // The first question is expanded to check that its fields stay inside the card.
  await page.getByTestId('assessment-editor-questions').locator('button[aria-expanded="false"]').first().click();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expectNothingOverflows(page, width);
  }
});

test('tabs follow the working order and the contents jump to questions and screens', async ({ page }) => {
  await openEditor(page, 'ru');
  const tabs = page.getByRole('navigation').getByRole('button', { name: /^(Основное|Экраны и вид|Вопросы|Настройки|Анкета|Предпросмотр|Где используется)$/ });
  await expect(tabs).toHaveText(['Основное', 'Экраны и вид', 'Вопросы', 'Настройки', 'Анкета', 'Предпросмотр', 'Где используется']);
  await page.setViewportSize({ width: 1280, height: 900 });
  const outline = page.getByRole('navigation', { name: 'Содержание' });
  await expect(outline.getByRole('button', { name: /Экран начала/ })).toBeVisible();
  await expect(outline.getByRole('button', { name: /Экран конца/ })).toBeVisible();
  await outline.getByRole('button', { name: /Порядок действий/ }).click();
  await expect(page.getByRole('textbox', { name: 'Текст вопроса' })).toBeVisible();
  await expect(page.getByLabel(/^Название вопроса/)).toHaveCount(0);
  await outline.getByRole('button', { name: /Экран начала/ }).click();
  await expect(page.getByRole('button', { name: 'Экраны и вид', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('rare actions are in one menu and the save bar does not cover the content', async ({ page }) => {
  await openEditor(page, 'ru');
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.getByRole('button', { name: 'Ещё', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Копировать' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'В архив' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('assessment-editor-questions').getByRole('button', { name: 'Редактировать' }).click();
  await page.getByText(/^Дополнительно/).click();
  await page.getByLabel('Баллы', { exact: true }).fill('3');
  const bar = page.getByRole('status').filter({ hasText: 'Несохранённые изменения' }).locator('..');
  await expect(bar).toBeVisible();
  const box = await bar.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(700 + 1);
  expect(box!.y).toBeGreaterThan(300);
});
