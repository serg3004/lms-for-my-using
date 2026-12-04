import { expect, test } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 622: "Screens and look" keeps the start screen, the end screen and the look in one place with a sample of the screen.
const labels = {
  ru: { start: 'Экран начала', end: 'Конец', sample: 'Так увидит сотрудник', none: 'Не показывать экран' },
  en: { start: 'Start screen', end: 'End', sample: 'What the employee sees', none: 'Do not show the screen' },
  kk: { start: 'Бастау экраны', end: 'Соңы', sample: 'Қызметкер былай көреді', none: '' },
  zh: { start: '开始页', end: '结束', sample: '员工看到的样子', none: '' },
} as const;

async function open(page: Parameters<typeof openTypedAssessment>[0], locale: 'ru' | 'en' | 'kk' | 'zh' = 'ru') {
  await openTypedAssessment(page, { role: 'admin', locale });
  await page.route('**/api/v1/assessment-images', (route) => route.fulfill({ json: { id: '38800000-0000-4000-8000-0000000000aa.png' } }));
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=screens`);
  await expect(page.getByRole('heading', { name: labels[locale].start, level: 3 })).toBeVisible();
}

test('the start picture is uploaded in the screens tab and shown in the sample', async ({ page }) => {
  await open(page);
  const sample = page.getByRole('complementary', { name: 'Так увидит сотрудник' });
  await expect(sample.getByRole('heading', { name: 'Проверка знаний' })).toBeVisible();
  await expect(sample).toContainText('Картинка не добавлена');
  await page.locator('input[type=file]').setInputFiles({ name: 'start.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect(sample.getByRole('img')).toBeVisible();
  await expect(sample).not.toContainText('Картинка не добавлена');
  await page.getByRole('button', { name: 'Удалить' }).click();
  await expect(sample).toContainText('Картинка не добавлена');
});

test('the sample follows the end screen choice and the switch', async ({ page }) => {
  await open(page);
  const sample = page.getByRole('complementary', { name: 'Так увидит сотрудник' });
  await sample.getByRole('button', { name: 'Конец' }).click();
  await expect(sample).toContainText('Тест завершён');
  await page.getByLabel('Финальный экран').selectOption('none');
  await expect(sample).toContainText('Экран конца не показывается');
  await page.getByLabel('Финальный экран').selectOption('message');
  await expect(sample).toContainText('Сообщение пока не введено');
  await sample.getByRole('button', { name: 'Начало' }).click();
  await page.getByLabel('Показывать титульный экран').uncheck();
  await expect(sample).toContainText('Экран начала выключен');
});

test('the button shape changes the button of the sample', async ({ page }) => {
  await open(page);
  const button = page.getByRole('complementary', { name: 'Так увидит сотрудник' }).getByText('Начать тест');
  await expect(button).toHaveCSS('border-radius', '8px');
  await page.getByLabel('Форма кнопок').selectOption('pill');
  await expect(button).toHaveCSS('border-radius', '999px');
  await page.getByLabel('Форма кнопок').selectOption('square');
  await expect(button).toHaveCSS('border-radius', '0px');
});

for (const locale of ['ru', 'en', 'kk', 'zh'] as const) {
  test(`the tab has no horizontal overflow, ${locale}`, async ({ page }) => {
    for (const width of [360, 768, 1280, 2000]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, locale);
      await expect(page.getByRole('complementary', { name: labels[locale].sample })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${locale} ${width}`).toBeLessThanOrEqual(0);
    }
  });
}
