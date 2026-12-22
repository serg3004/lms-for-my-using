import { expect, test } from '@playwright/test';

import { installLookAiMocks } from '../fixtures/look-ai.js';

test('Stage 27.20: the administrator changes the colour and the look and the whole page follows after saving', async ({ page }) => {
  const calls = await installLookAiMocks(page);
  await page.goto('/admin/appearance');
  await expect(page.getByRole('heading', { name: 'Оформление', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Бирюзовый' }).click();
  await page.getByRole('button', { name: 'Компактная' }).click();
  await page.getByLabel('Название в меню').fill('Школа ремесла');
  await page.locator('.pp-savebar').getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Оформление сохранено.')).toBeVisible();
  expect(calls.themeSaved.at(-1)).toMatchObject({ platformName: 'Школа ремесла', colorPrimary: '#0f766e', density: 'compact' });
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await expect(page.locator('.admin-sidebar, aside').getByText('Школа ремесла').first()).toBeVisible();
});

test('Stage 27.20: an exported look is read back from the import tab', async ({ page }) => {
  await installLookAiMocks(page);
  await page.goto('/admin/appearance');
  await page.getByRole('tab', { name: 'Импорт и экспорт' }).click();
  await page.getByLabel('Импорт оформления').fill('{"colorPrimary":"#be185d"}');
  await page.getByRole('button', { name: 'Применить' }).click();
  await page.getByRole('tab', { name: 'Основное' }).click();
  await expect(page.locator('#look-hex')).toHaveValue('#be185d');
});

test('Stage 27.20: AI settings are saved with the agreement, the abilities and the profile; the trial chat answers', async ({ page }) => {
  const calls = await installLookAiMocks(page);
  await page.goto('/admin/ai');
  await expect(page.getByRole('heading', { name: 'AI', level: 1 })).toBeVisible();
  await page.locator('label[for="ai-enabled"]').click();
  await page.locator('label[for="ai-consent"]').click();
  await page.locator('label[for="ai-ability-ask"]').click();
  await page.getByRole('button', { name: 'Методист' }).click();
  await page.locator('.pp-savebar').getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Настройки AI сохранены.')).toBeVisible();
  expect(calls.aiSaved.at(-1)).toMatchObject({ enabled: true, consent: true });
  expect((calls.aiSaved.at(-1)?.['features'] as string[])).toContain('ask');
  expect(String((calls.aiSaved.at(-1)?.['profile'] as { instruction: string }).instruction)).toContain('методист');

  await page.getByPlaceholder('Напишите вопрос').fill('Что в курсе по безопасности?');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByText('Это ответ помощника.')).toBeVisible();
  expect(calls.asked).toHaveLength(1);
});

test('Stage 27.20: the helper settings dialog changes the mascot and the choice goes to the profile', async ({ page }) => {
  const calls = await installLookAiMocks(page);
  await page.goto('/admin/appearance');
  await page.getByRole('button', { name: 'Помощник, эффекты и звук' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Помощник, эффекты и звук' })).toBeVisible();
  await dialog.getByRole('button', { name: /Сова/ }).click();
  await expect.poll(() => calls.prefs.length).toBeGreaterThan(0);
  expect(calls.prefs.at(-1)).toMatchObject({ helper: { mascot: 'owl' } });
  expect(calls.prefs.at(-1)?.['helper']).not.toHaveProperty('corner');
  await dialog.getByRole('button', { name: 'Закрыть' }).first().click();
  await expect(dialog).toBeHidden();
});
