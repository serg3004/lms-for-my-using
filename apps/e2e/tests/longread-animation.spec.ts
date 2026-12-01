import { expect, test } from '@playwright/test';
import { addLongreadBlock, longreadEditorServer } from '../fixtures/longread-editor.js';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';

const lottieJson = JSON.stringify({ v: '5.7.0', fr: 30, ip: 0, op: 60, w: 100, h: 100, nm: 'spin', layers: [{ ddd: 0, ind: 1, ty: 4, nm: 'box', sr: 1, ip: 0, op: 60, st: 0, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 60, s: [360] }] }, p: { a: 0, k: [50, 50, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, shapes: [{ ty: 'rc', d: 1, s: { a: 0, k: [40, 40] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [0.15, 0.39, 0.92, 1] }, o: { a: 0, k: 100 } }] }] });
async function readerWith(page: import('@playwright/test').Page, kind: 'image' | 'lottie', loop: 'once' | 'loop' = 'loop') {
  const files = longreadFileServer(), server = await files.reader(page);
  server.draft.settings.allowPrint = true;
  if (kind === 'lottie') await page.route(`**/mock-longread-files/${mediaId(5)}.png`, (route) => route.fulfill({ contentType: 'application/json', body: lottieJson }));
  files.records.set(mediaId(5), { id: mediaId(5), fileName: 'spin.json', mimeType: 'application/json', sizeBytes: lottieJson.length, scanStatus: 'available' });
  server.draft.chapters[0]!.blocks = [
    { id: mediaId(20), type: 'animation', schemaVersion: 1, known: true, title: null, hidden: false, content: { kind, fileId: kind === 'lottie' ? mediaId(5) : mediaId(2), alt: 'Схема вращения', decorative: false, caption: 'Подпись к анимации', width: 100, align: 'center', loop } },
  ];
  await page.reload();
  return server;
}

test('PR 590: a picture animation plays, pauses to a still first frame, and prints as that frame', async ({ page }) => {
  await readerWith(page, 'image');
  const figure = page.locator('figure.la');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('img.la-live')).toHaveAttribute('alt', 'Схема вращения');
  await expect(figure.locator('figcaption')).toHaveText('Подпись к анимации');
  await expect(figure.locator('canvas')).toBeHidden();
  await figure.getByRole('button', { name: 'Пауза', exact: true }).click();
  await expect(figure.locator('img.la-live')).toHaveCount(0);
  await expect(figure.locator('canvas')).toBeVisible();
  await expect(figure.getByRole('button', { name: 'Играть', exact: true })).toBeVisible();
  await figure.getByRole('button', { name: 'Играть', exact: true }).click();
  await expect(figure.locator('img.la-live')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(figure.locator('canvas')).toBeVisible();
  await expect(figure.locator('img.la-live')).toBeHidden();
  await expect(figure.getByRole('button')).toBeHidden();
});

test('PR 590: with «reduce motion» the still first frame is shown and nothing starts by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await readerWith(page, 'image');
  const figure = page.locator('figure.la');
  await expect(figure.locator('canvas')).toBeVisible();
  await expect(figure.locator('img.la-live')).toHaveCount(0);
  await expect(figure.getByRole('button', { name: 'Играть', exact: true })).toBeVisible();
});

test('PR 590: a Lottie animation is drawn by the lazily loaded player and can be paused', async ({ page }) => {
  const scripts: string[] = []; page.on('response', (response) => { if (/lottie/i.test(response.url())) scripts.push(response.url()); });
  await readerWith(page, 'lottie');
  const figure = page.locator('figure.la');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('.la-lottie svg')).toBeVisible();
  expect(scripts.length).toBeGreaterThan(0);
  await figure.getByRole('button', { name: 'Пауза', exact: true }).click();
  await expect(figure.getByRole('button', { name: 'Играть', exact: true })).toBeVisible();
  await expect(figure.locator('.la-lottie svg')).toBeVisible();
});

test('PR 590: a page without an animation never loads the Lottie player', async ({ page }) => {
  const scripts: string[] = []; page.on('response', (response) => { if (/lottie/i.test(response.url())) scripts.push(response.url()); });
  await longreadFileServer().reader(page);
  await expect(page.getByAltText('Защитное оборудование').first()).toBeVisible();
  expect(scripts).toEqual([]);
});

test('PR 590: an author adds an animation block, picks the kind and uploads only files of that kind', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page, { empty: true });
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'animation');
  await expect.poll(() => server.snapshot().chapters[1]!.blocks.map((block) => block.type)).toEqual(['animation']);
  const block = page.getByRole('article').filter({ has: page.getByLabel('Вид анимации') });
  await block.getByLabel('Загрузить или заменить файл анимации').setInputFiles({ name: 'scheme.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>') });
  await expect.poll(() => files.uploaded.length).toBe(1);
  expect(files.batches[0]).toEqual([expect.objectContaining({ fileName: 'scheme.svg', mimeType: 'image/svg+xml' })]);
  await expect.poll(() => server.snapshot().chapters[1]!.blocks[0]!.content).toMatchObject({ kind: 'image', fileId: files.uploaded[0] });
  await block.getByLabel('Альтернативный текст').fill('Схема линии');
  await block.getByLabel('Вид анимации').selectOption('lottie');
  await expect.poll(() => server.snapshot().chapters[1]!.blocks[0]!.content).toMatchObject({ kind: 'lottie', fileId: null, alt: 'Схема линии' });
  await block.getByLabel('Загрузить или заменить файл анимации').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([1]) });
  await expect(page.getByRole('alert')).toBeVisible();
  expect(files.batches).toHaveLength(1);
  await block.getByLabel('Загрузить или заменить файл анимации').setInputFiles({ name: 'spin.json', mimeType: 'application/json', buffer: Buffer.from(lottieJson) });
  await expect.poll(() => files.uploaded.length).toBe(2);
  expect(files.batches[1]).toEqual([expect.objectContaining({ fileName: 'spin.json', mimeType: 'application/json' })]);
});

test('PR 590: the animation block exists in the editor of a fresh longread', async ({ page }) => {
  await longreadEditorServer().attach(page);
  await page.getByRole('button', { name: /^Вставить блок на позицию / }).last().click();
  await expect(page.locator('[data-block-type="animation"]').first()).toBeVisible();
});
