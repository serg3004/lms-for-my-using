import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { longreadFileServer } from '../fixtures/longread-files.js';

const png = readFileSync(new URL('../fixtures/assets/longread-safety.png', import.meta.url));

async function openImageSettings(page: import('@playwright/test').Page) {
  await page.getByRole('article', { name: '1. Изображение', exact: true }).getByRole('button', { name: '1. Изображение', exact: true }).click();
  return page.locator('#lr-block-settings, .lr-block-fields');
}

test('a picture dropped on the zone is uploaded with progress and is shown at once (PR 635)', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page);
  const panel = await openImageSettings(page);
  const zone = panel.locator('.lr-dropzone').first();
  await expect(zone).toContainText('Перетащите картинку сюда');
  const data = await page.evaluateHandle((bytes) => { const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(bytes)], 'dropped.png', { type: 'image/png' })); return transfer; }, [...png]);
  await zone.dispatchEvent('dragover', { dataTransfer: data });
  await expect(zone).toHaveAttribute('data-dragging', 'true');
  await zone.dispatchEvent('drop', { dataTransfer: data });
  await expect.poll(() => files.uploaded.length).toBe(1);
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[0]!.content as { fileId: string }).fileId).toBe(files.uploaded[0]);
  await expect(zone).not.toHaveAttribute('data-dragging', 'true');
});

test('a picture can be chosen from the already uploaded ones, not uploaded twice (PR 635)', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page);
  const panel = await openImageSettings(page);
  await panel.getByRole('button', { name: 'Выбрать из загруженных', exact: true }).click();
  await expect(panel.getByRole('listitem')).toHaveCount(2);
  await panel.getByRole('button', { name: /Использовать equipment\.png/ }).click();
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[0]!.content as { fileId: string }).fileId).toMatch(/./);
  expect(files.uploaded).toHaveLength(0);
});

test('a picture saved under the wrong extension is uploaded as what it really is', async ({ page }) => {
  const files = longreadFileServer(); await files.editor(page);
  const panel = await openImageSettings(page);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBP'), Buffer.alloc(16)]);
  await panel.getByLabel('Заменить изображение').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: webp });
  await expect.poll(() => files.batches.length).toBe(1);
  expect(files.batches[0]).toEqual([{ fileName: 'photo.webp', mimeType: 'image/webp', sizeBytes: webp.length }]);
});

test('a wrong file is refused with a readable message before any request (PR 635)', async ({ page }) => {
  const files = longreadFileServer(); await files.editor(page);
  const panel = await openImageSettings(page);
  await panel.getByLabel('Заменить изображение').setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(panel.getByRole('alert')).toBeVisible();
  expect(files.batches).toHaveLength(0);
});

test('the drop zone and the uploaded list do not overflow at 360 px (PR 635)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const files = longreadFileServer(); await files.editor(page);
  const panel = await openImageSettings(page);
  await panel.getByRole('button', { name: 'Выбрать из загруженных', exact: true }).click();
  await expect(panel.getByRole('listitem').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
