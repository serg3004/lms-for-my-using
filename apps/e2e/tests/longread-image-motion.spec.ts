import { expect, test, type Page } from '@playwright/test';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';

const motion = { mode: 'preset', preset: 'zoom', speed: 'normal', repeat: 'loop', printFrame: 'start', parts: [], steps: [], callouts: [] };
async function openAnimate(page: Page) {
  const files = longreadFileServer(), server = await files.editor(page);
  const block = page.getByRole('article', { name: '1. Изображение', exact: true });
  await block.getByRole('button', { name: '1. Изображение', exact: true }).click();
  const panel = page.locator('#lr-block-settings, .lr-block-fields');
  await panel.getByRole('button', { name: 'Анимировать', exact: true }).click();
  return { files, server, dialog: page.getByRole('dialog', { name: 'Анимировать картинку' }) };
}

test('PR 591: three presses turn a picture into an animation, which can be removed again', async ({ page }) => {
  const { server, dialog } = await openAnimate(page);
  await expect(dialog.locator('.am-preset')).toHaveCount(12);
  await dialog.getByRole('button', { name: 'Появление кругом', exact: true }).click();
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[0]!.content).toMatchObject({ motion: { mode: 'preset', preset: 'revealCircle', repeat: 'loop' } });
  const panel = page.locator('#lr-block-settings, .lr-block-fields');
  await panel.getByRole('button', { name: 'Изменить анимацию', exact: true }).click();
  await dialog.getByRole('button', { name: 'Убрать анимацию', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[0]!.content).not.toHaveProperty('motion');
  await expect(panel.getByRole('button', { name: 'Анимировать', exact: true })).toBeVisible();
});

test('PR 591: in the «By parts» mode only the outlined area is copied and moved', async ({ page }) => {
  const { server, dialog } = await openAnimate(page);
  await dialog.getByRole('tab', { name: 'По частям', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Сохранить', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Прямоугольник', exact: true }).click();
  const stage = dialog.locator('.am-layer');
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7, { steps: 4 }); await page.mouse.up();
  await expect(dialog.getByText('Область 1', { exact: false }).first()).toBeVisible();
  await dialog.getByLabel('Движение').selectOption('pulse');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[0]!.content).toMatchObject({ motion: { mode: 'parts', parts: [{ shape: 'rect', motion: 'pulse' }] } });
  const saved = (server.snapshot().chapters[0]!.blocks[0]!.content as { motion: { parts: { points: { x: number; y: number }[] }[] } }).motion.parts[0]!.points;
  expect(saved[0]!.x).toBeGreaterThan(10); expect(saved[1]!.x).toBeGreaterThan(saved[0]!.x);
});

test('PR 591: the dialog works from the keyboard and closes with Escape', async ({ page }) => {
  const { dialog } = await openAnimate(page);
  await dialog.getByRole('tab', { name: 'Подобрать', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('tab', { name: 'По частям', exact: true })).toHaveAttribute('aria-selected', 'true');
  await dialog.getByRole('button', { name: 'Добавить область', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Слева, %').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

async function readerWithMotion(page: Page, value: Record<string, unknown>) {
  const files = longreadFileServer(), server = await files.reader(page);
  server.draft.settings.allowPrint = true;
  server.draft.chapters[0]!.blocks = [{ id: mediaId(21), type: 'image', schemaVersion: 1, known: true, title: null, hidden: false, content: { fileId: mediaId(2), alt: 'Станок', caption: '', width: 100, align: 'center', motion: value } }];
  await page.reload();
}

test('PR 591: a reader sees the movement, can pause it, and print shows the picture without it', async ({ page }) => {
  await readerWithMotion(page, motion);
  const stage = page.locator('.mi');
  await stage.scrollIntoViewIfNeeded();
  await expect(stage.locator('img.mi-base')).toHaveAttribute('alt', 'Станок');
  await expect(stage.getByRole('button', { name: 'Пауза анимации', exact: true })).toBeVisible();
  await expect.poll(() => stage.locator('.mi-world').evaluate((node) => node.getAnimations().length)).toBe(1);
  await stage.getByRole('button', { name: 'Пауза анимации', exact: true }).click();
  await expect.poll(() => stage.locator('.mi-world').evaluate((node) => node.getAnimations()[0]?.playState)).toBe('paused');
  await page.emulateMedia({ media: 'print' });
  await expect(stage.getByRole('button')).toBeHidden();
});

test('PR 591: with «reduce motion» nothing moves and the callouts stay readable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await readerWithMotion(page, { ...motion, mode: 'steps', steps: [{ scale: 150, x: 0, y: 0, rotate: 0, opacity: 100 }],
    callouts: [{ id: '00000000-0000-4000-8000-000000000031', kind: 'label', x: 10, y: 10, w: 30, h: 10, text: 'Кнопка пуск', step: 1 }] });
  const stage = page.locator('.mi');
  await stage.scrollIntoViewIfNeeded();
  await expect(stage.getByText('Кнопка пуск')).toBeVisible();
  await expect(stage.getByRole('button', { name: 'Включить анимацию', exact: true })).toBeVisible();
  expect(await stage.locator('.mi-world').evaluate((node) => node.getAnimations().length)).toBe(0);
});
