import { expect, test } from '@playwright/test';
import { addLongreadBlock, longreadEditorServer, longreadLessonId } from '../fixtures/longread-editor.js';
import { openMore } from '../fixtures/longread-panel.js';

test('PR 639: the panel has three tabs and keeps the block, reading and appearance settings apart', async ({ page }) => {
  await longreadEditorServer().attach(page);
  await page.locator('.lr-block-label').first().click();
  const tabs = page.getByRole('tablist', { name: 'Панель свойств' });
  await expect(tabs.getByRole('tab')).toHaveText(['Блок', 'Чтение', 'Оформление']);
  await expect(tabs.getByRole('tab', { name: 'Блок' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#lr-block-settings')).toBeVisible();
  await expect(page.locator('#lr-block-settings')).toContainText('правятся прямо в блоке');

  await tabs.getByRole('tab', { name: 'Чтение' }).click();
  await expect(page.locator('#lr-block-settings')).toBeHidden();
  await expect(page.locator('#lr-settings')).toBeVisible();
  await expect(page.locator('details.lr-theme')).toBeHidden();

  await tabs.getByRole('tab', { name: 'Оформление' }).click();
  await expect(tabs.getByRole('tab', { name: 'Оформление' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('details.lr-theme')).toBeVisible();

  await tabs.getByRole('tab', { name: 'Блок' }).click();
  await expect(page.locator('#lr-block-settings')).toBeVisible();
});

test('PR 639: «Ещё» holds translations, access, collaboration, templates and where the longread is used', async ({ page }) => {
  await longreadEditorServer().attach(page, { entity: { placements: 1 } });
  await page.getByRole('button', { name: 'Ещё: переводы, доступ, совместная работа, обмен', exact: true }).click();
  const items = page.getByRole('menuitem');
  await expect(items).toContainText(['Переводы', 'Назначить и ссылка', 'Совместная работа']);
  await expect(items.filter({ hasText: 'Где используется' })).toHaveCount(1);
  await expect(items.filter({ hasText: 'Аналитика' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await openMore(page, 'Переводы');
  await expect(page.getByRole('dialog', { name: 'Переводы' })).toBeVisible();
});

test('PR 639: the publish window shows what blocks publishing and the accessibility remarks, and publishes only on confirmation', async ({ page }) => {
  await longreadEditorServer().attach(page);
  let published = 0;
  await page.route(`**/api/v1/lessons/${longreadLessonId}/longread/publish`, (route) => { published += 1; return route.fulfill({ json: { version: 3 } }); });
  await page.route('**/api/v1/**/publish-check', (route) => route.fulfill({ json: {
    ok: false, reasons: [{ code: 'empty_document', message: 'A longread needs at least one visible chapter with content' }],
    warnings: [{ code: 'missing_image_description', chapter: 'Введение', chapterIndex: 0, blockIndex: 0 }],
  } }));
  await page.getByRole('button', { name: 'Опубликовать версию', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Публикация лонгрида' });
  await expect(dialog).toContainText('Публикации мешает');
  await expect(dialog).toContainText('нет ни одной видимой главы с содержимым');
  await expect(dialog).toContainText('Глава 1 «Введение», блок 1');
  await expect(dialog.getByRole('button', { name: 'Опубликовать', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(published).toBe(0);

  await page.route('**/api/v1/**/publish-check', (route) => route.fulfill({ json: { ok: true, reasons: [], warnings: [] } }));
  await page.getByRole('button', { name: 'Опубликовать версию', exact: true }).click();
  await expect(dialog).toContainText('Замечаний по доступности нет.');
  await dialog.getByRole('button', { name: 'Опубликовать', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Опубликована версия 3.' })).toBeVisible();
  expect(published).toBe(1);
});

test('PR 639: the panel is always there: «Блок не выбран» with a way to add a block, and «Эта глава» in the reading tab', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  const panel = page.getByRole('region', { name: 'Блок не выбран' });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Нажмите на название блока');
  await panel.getByRole('button', { name: '+ Добавить блок' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('tab', { name: 'Чтение' }).click();
  await page.getByLabel('Название этой главы', { exact: true }).fill('Новое название');
  await expect.poll(() => server.snapshot().chapters[0]!.title).toBe('Новое название');
  await page.getByLabel('Скрыть главу от читателей').check();
  await expect.poll(() => server.snapshot().chapters[0]!.hidden).toBe(true);
});

test('PR 639: the settings of a video, a task and a gallery are in the panel, the page shows what the reader sees', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  for (const [type, label] of [['video', 'Источник видео'], ['gallery', 'Вид'], ['continue', 'Условие продолжения']] as const) {
    await addLongreadBlock(page, type);
    const panel = page.locator('#lr-block-settings');
    await expect(panel.getByLabel(label, { exact: true }).first()).toBeVisible();
    await expect(page.locator('.lr-canvas').getByLabel(label, { exact: true })).toHaveCount(0);
  }
});

test('PR 638: the formatting bar floats over the selected text and is reachable by keyboard', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  const text = page.getByRole('textbox', { name: 'Текст', exact: true });
  const bar = page.getByRole('group', { name: 'Форматирование текста', exact: true });
  await text.fill('Безопасный текст');
  await expect(bar).not.toHaveAttribute('data-open', '');
  await text.press('ControlOrMeta+a');
  await expect(bar).toHaveAttribute('data-open', '');
  const box = (await bar.boundingBox())!, field = (await text.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(field.y + 1);
  await bar.getByRole('button', { name: 'Курсив', exact: true }).click();
  await expect(text.locator('em')).toHaveText('Безопасный текст');
  await text.press('End');
  await page.keyboard.press('Shift+Tab');
  await expect(bar.locator(':focus')).toHaveCount(1);
  await expect(bar).toBeVisible();
});
