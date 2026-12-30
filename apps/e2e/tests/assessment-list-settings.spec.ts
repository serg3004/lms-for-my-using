import { expect, test } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 624: the list row has the daily actions, the settings are groups, the save bar never hides a field.
type Locale = 'ru' | 'en' | 'kk' | 'zh';
const standalone = { id: typedAssessmentId, organizationId: 'org-388', courseId: null, courseTitle: null, title: 'Проверка знаний', slug: 'typed-quiz', status: 'published', passingScore: 70, maxAttempts: 1, createdAt: '2026-10-31T00:00:00Z', questionsCount: 1, attemptsCount: 0, mode: 'graded', places: [] };

async function openList(page: Parameters<typeof openTypedAssessment>[0], locale: Locale = 'ru') {
  await openTypedAssessment(page, { role: 'admin', locale });
  await page.route('**/api/v1/assessments/library**', (route) => route.fulfill({ json: { items: [standalone], total: 1, page: 1, pageSize: 25 } }));
  await page.route('**/api/v1/assessments/*/standalone/**', (route) => route.fulfill({ json: { roles: [], users: [], assignments: [] } }));
  await page.goto('/admin/assessments');
  await expect(page.getByRole('row', { name: /Проверка знаний/ })).toBeVisible();
}

test('the row has Open, Assign and a menu in one line, all reachable from the keyboard', async ({ page }) => {
  await openList(page);
  const row = page.getByRole('row', { name: /Проверка знаний/ });
  await expect(row.getByRole('button', { name: 'Открыть', exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Назначить', exact: true })).toBeVisible();
  const open = await row.getByRole('button', { name: 'Открыть', exact: true }).boundingBox();
  const menu = await row.getByRole('button', { name: /Действия/ }).boundingBox();
  expect(Math.abs((open?.y ?? 0) - (menu?.y ?? 99))).toBeLessThan(4);
  await row.getByRole('button', { name: 'Открыть', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(row.getByRole('button', { name: 'Назначить', exact: true })).toBeFocused();
  await row.getByRole('button', { name: 'Назначить', exact: true }).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('rare actions moved into the menu: archive, copy, delete', async ({ page }) => {
  await openList(page);
  await page.getByRole('row', { name: /Проверка знаний/ }).getByRole('button', { name: /Действия/ }).click();
  for (const name of ['В архив', 'Копировать', 'Удалить', 'Предпросмотр', 'Назначения и ссылка']) await expect(page.getByRole('menuitem', { name })).toBeVisible();
});

test('settings are three groups, the lesson for a mistake and a block of co-authors, the save bar does not hide the last field', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await openTypedAssessment(page, { role: 'admin' });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=settings`);
  const headings = page.locator('.assessment-settings__group h3');
  await expect(headings).toHaveText(['Основные', 'Прохождение', 'Дополнительные', 'Урок после ошибки', 'Соавторы и создатель']);
  await page.getByLabel('Проходной балл').fill('80');
  await expect(page.locator('.assessment-editor-footer')).toBeVisible();
  const last = page.locator('.assessment-settings__group').nth(2).locator('input, select').last();
  await last.scrollIntoViewIfNeeded();
  const covered = await last.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !(top === element || element.contains(top) || top?.closest('label')?.contains(element));
  });
  expect(covered).toBe(false);
});

for (const locale of ['ru', 'en', 'kk', 'zh'] as const) {
  test(`the list row and the settings have no horizontal overflow, ${locale}`, async ({ page }) => {
    for (const width of [360, 768, 1280, 2000]) {
      await page.setViewportSize({ width, height: 900 });
      await openList(page, locale);
      const listOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(listOverflow, `list ${locale} ${width}`).toBeLessThanOrEqual(0);
      await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=settings`);
      await expect(page.locator('.assessment-settings__group').first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `settings ${locale} ${width}`).toBeLessThanOrEqual(0);
    }
  });
}
