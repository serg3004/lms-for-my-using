import { readFileSync } from 'node:fs';
import { fillRich } from '../fixtures/rich-fill.js';
import { expect, test } from '@playwright/test';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';
const png = readFileSync(new URL('../fixtures/assets/longread-safety.png', import.meta.url));
const imageFile = (name = 'replacement.png') => ({ name, mimeType: 'image/png', buffer: png });
const pdfFile = (n: number) => ({ name: `instruction-${n}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nsynthetic\n%%EOF') });

test('learner sees document/chapter covers, alt, captions and downloads an attachment through a fresh URL', async ({ page }) => {
  const files = longreadFileServer(); await files.reader(page);
  await expect(page.getByAltText('Защитное оборудование')).toHaveCount(3);
  await expect(page.getByText('Обложка документа', { exact: true })).toBeVisible();
  await expect(page.getByText('Обложка главы', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Скачать: Инструкция по безопасности.pdf', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('Инструкция по безопасности.pdf'); expect(files.signed).toContain(mediaId(3));
});
test('image replacement keeps its caption/alt/geometry after saving and reloading', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page);
  const block = page.getByRole('article', { name: '1. Изображение', exact: true });
  await block.getByRole('button', { name: '1. Изображение', exact: true }).click();
  const panel = page.locator('#lr-block-settings');
  await panel.getByLabel('Альтернативный текст', { exact: false }).fill('Новая схема 123');
  await fillRich(page, panel.getByRole('textbox', { name: 'Подпись', exact: true }), 'Новая подпись'); await panel.getByLabel('Ширина, %').fill(''); await expect(panel.getByLabel('Ширина, %')).toBeVisible(); await panel.getByLabel('Ширина, %').fill('60');
  await panel.getByLabel('Расположение изображения', { exact: true }).selectOption('end');
  await panel.getByLabel('Заменить изображение').setInputFiles(imageFile());
  await expect.poll(() => files.uploaded.length).toBe(1);
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[0]!.content).toMatchObject({ alt: 'Новая схема 123', caption: expect.stringContaining('Новая подпись'), width: 60, align: 'end', fileId: files.uploaded[0] });
  await page.reload(); await expect(block.getByAltText('Новая схема 123')).toBeVisible(); await expect(block.locator('figcaption').filter({ hasText: 'Новая подпись' })).toBeVisible();
});
test('document and chapter covers can be removed and remain removed after reload', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page);
  await page.getByRole('button', { name: 'Настройки читателя', exact: true }).click();
  for (const name of ['Обложка документа', 'Обложка главы']) {
    await page.getByRole('tab', { name: name === 'Обложка главы' ? 'Оформление' : 'Чтение', exact: true }).click();
    const details = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: new RegExp(`^${name}$`) }) });
    await details.locator('summary').click(); await details.getByRole('button', { name: 'Удалить обложку', exact: true }).click();
  }
  await expect.poll(() => server.snapshot().settings.cover).toBeNull(); await expect.poll(() => server.snapshot().chapters[0]!.cover).toBeNull();
  await page.reload(); await page.getByRole('button', { name: 'Настройки читателя', exact: true }).click(); await page.getByRole('tab', { name: 'Оформление', exact: true }).click(); await page.locator('summary').filter({ hasText: /^Обложка главы$/ }).click();
  await expect(page.getByRole('button', { name: 'Добавить обложку', exact: true })).toBeVisible();
});
test('rejects 21 selected attachments before sending a request and accepts 20 without a document-wide cap', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page);
  await page.getByRole('button', { name: '2. Вложения', exact: true }).click();
  const input = page.getByRole('article', { name: '2. Вложения', exact: true }).getByLabel('Добавить вложения');
  await input.setInputFiles(Array.from({ length: 21 }, (_, i) => pdfFile(i))); await expect(page.getByRole('alert')).toContainText('от 1 до 20'); expect(files.batches).toHaveLength(0);
  await input.setInputFiles(Array.from({ length: 20 }, (_, i) => pdfFile(i)));
  await expect.poll(() => files.uploaded.length).toBe(20); expect(files.batches[0]).toHaveLength(20);
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[1]!.content.files as unknown[]).length).toBe(21);
});
test('uses direct multipart upload above 8 MB with bounded parts and the longread completion route', async ({ page }) => {
  const files = longreadFileServer(); await files.editor(page);
  await page.getByRole('button', { name: '2. Вложения', exact: true }).click();
  const bytes = Buffer.alloc(9 * 1024 * 1024); bytes.write('%PDF-1.7\n');
  await page.getByRole('article', { name: '2. Вложения', exact: true }).getByLabel('Добавить вложения').setInputFiles({ name: 'large.pdf', mimeType: 'application/pdf', buffer: bytes });
  await expect.poll(() => files.uploaded.length).toBe(1); expect(files.multipartParts.sort((a, b) => a - b)).toEqual([1024 * 1024, 8 * 1024 * 1024]);
});
test('author preview displays media and attachments without writing learning records', async ({ page }) => {
  const files = longreadFileServer(); await files.editor(page);
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click(); const dialog = page.getByRole('dialog', { name: /Предпросмотр/ });
  await expect(dialog.getByAltText('Защитное оборудование')).toHaveCount(3); await expect(dialog.getByRole('button', { name: /^Скачать:/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Телефон' }).click(); expect((await dialog.locator('.longread-reader').boundingBox())!.width).toBeLessThanOrEqual(375);
  expect(files.learningWrites).toEqual([]);
});
test('an unavailable file does not expose a stale URL or break the reader', async ({ page }) => {
  const files = longreadFileServer(); await files.reader(page); files.deny(); await page.reload();
  await expect(page.getByText('Файл недоступен или ещё не прошёл проверку.').first()).toBeVisible();
  const before = files.signed.length; await page.getByRole('button', { name: /^Скачать:/ }).click();
  await expect(page.getByRole('alert')).toContainText('Файл недоступен'); expect(files.signed).toHaveLength(before);
});
for (const width of [375, 768, 1440]) test(`media is responsive in RTL at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await longreadFileServer().reader(page, 'rtl');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
for (const [locale, label] of [['en', 'Replace image'], ['kk', 'Суретті ауыстыру'], ['zh', '更换图片']] as const) test(`media controls are localized in ${locale}`, async ({ page }) => {
  await longreadFileServer().editor(page, { locale });
  await page.locator('.lr-block-label').first().click();
  await expect(page.locator('#lr-block-settings').getByLabel(label)).toBeVisible();
});

for (const role of ['admin', 'instructor'] as const) test(`${role} attachment controls fit 375px after fonts load`, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 }); await longreadFileServer().editor(page, { role });
  await page.getByRole('button', { name: '2. Вложения', exact: true }).click();
  const remove = page.getByRole('button', { name: 'Убрать файл: Инструкция по безопасности.pdf', exact: true });
  await remove.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const box = (await remove.boundingBox())!; expect(box.x + box.width).toBeLessThanOrEqual(375);
});
