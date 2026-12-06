import { expect, test } from '@playwright/test';
import { longreadEditorServer } from '../fixtures/longread-editor.js';

test('PR 557: an author sets the look, a chapter background and a template, and a pale colour is refused', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await page.getByRole('tab', { name: 'Чтение', exact: true }).click(); await page.getByRole('tab', { name: 'Оформление', exact: true }).click();
  await page.locator('details.lr-theme > summary').click();
  const accent = page.locator('details.lr-theme .color-field__hex');
  await accent.fill('#FFEB3B');
  await expect(page.getByRole('alert').filter({ hasText: 'слишком светлый' })).toBeVisible();
  await accent.fill('#1565C0');
  await expect(page.getByRole('alert').filter({ hasText: 'слишком светлый' })).toHaveCount(0);
  await page.getByLabel('Шрифт текста', { exact: true }).selectOption('serif');
  await expect.poll(() => server.snapshot().settings.theme).toMatchObject({ accent: '#1565C0', bodyFont: { kind: 'preset', preset: 'serif' }, headingFont: { kind: 'preset', preset: 'system' } });
  await expect(page.locator('.lr-theme__sample')).toHaveClass(/lr-accent/);

  await page.locator('div.lr-theme .color-field__hex').fill('#1B2A41');
  await expect(page.getByRole('alert').filter({ hasText: 'слишком тёмный' })).toBeVisible();
  await page.locator('div.lr-theme .color-field__hex').fill('#E3F2FD');
  await expect.poll(() => server.snapshot().chapters[1]!.background).toBe('#E3F2FD');

  await page.getByRole('button', { name: /^Вставить блок на позицию / }).last().click();
  await page.getByRole('dialog', { name: 'Галерея блоков', exact: true }).getByRole('tab', { name: 'Шаблоны', exact: true }).click();
  await page.getByRole('dialog', { name: 'Галерея блоков', exact: true }).getByRole('button', { name: 'Пошаговая инструкция', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[1]!.blocks.map((block) => block.type)).toEqual(expect.arrayContaining(['heading', 'list']));
  const list = server.snapshot().chapters[1]!.blocks.find((block) => block.type === 'list')!;
  expect(list.content).toMatchObject({ ordered: true, items: [{ runs: [{ text: 'Пункт 1' }] }, {}, {}, {}] });
});

test('PR 557: an administrator makes the theme the default, with ready fonts only', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  let sent: unknown = null;
  await page.route('**/api/v1/longreads/default-theme', (route) => { sent = route.request().postDataJSON(); return route.fulfill({ json: { theme: sent } }); });
  await page.getByRole('tab', { name: 'Чтение', exact: true }).click(); await page.getByRole('tab', { name: 'Оформление', exact: true }).click();
  await page.locator('details.lr-theme > summary').click();
  await page.locator('details.lr-theme .color-field__hex').fill('#2E7D32');
  await page.getByRole('button', { name: 'Сделать темой по умолчанию', exact: true }).click();
  await expect(page.getByText('Тема сохранена: новые лонгриды начнут с неё.')).toBeVisible();
  expect(sent).toEqual({ accent: '#2E7D32', headingFont: { kind: 'preset', preset: 'system' }, bodyFont: { kind: 'preset', preset: 'system' } });
});

test('PR 557: an instructor does not see «make default», and a custom font needs the confirmation first', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page, { role: 'instructor' });
  await page.getByRole('tab', { name: 'Чтение', exact: true }).click(); await page.getByRole('tab', { name: 'Оформление', exact: true }).click();
  await page.locator('details.lr-theme > summary').click();
  await expect(page.getByRole('button', { name: 'Сделать темой по умолчанию' })).toHaveCount(0);
  await page.getByLabel('Шрифт заголовков', { exact: true }).selectOption('custom');
  await expect(page.locator('input[type=file][accept=".woff2,.woff"]')).toHaveCount(0);
  await page.getByLabel('Подтверждаю, что имею право использовать этот шрифт в материалах').check();
  await expect(page.locator('input[type=file][accept=".woff2,.woff"]')).toBeVisible();
});

test('PR 588: an author turns animations on for the whole longread; they stay off until then', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('tab', { name: 'Чтение', exact: true }).click(); await page.getByRole('tab', { name: 'Оформление', exact: true }).click();
  await page.locator('details.lr-theme > summary').click();
  expect(server.snapshot().settings.theme?.motion).toBeUndefined();
  await expect(page.getByLabel('Появление', { exact: true })).toHaveCount(0);
  await page.getByLabel('Включить анимации появления').check();
  await page.getByLabel('Появление', { exact: true }).selectOption('left');
  await page.getByLabel('Скорость', { exact: true }).selectOption('fast');
  await page.getByLabel('Полоса прогресса чтения вверху').check();
  await expect.poll(() => server.snapshot().settings.theme?.motion).toEqual({ enabled: true, effect: 'left', speed: 'fast', parallax: false, progressBar: true, stickyTitle: false });
});
