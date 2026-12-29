import { expect, test } from '@playwright/test';
import { addLongreadBlock, longreadEditorServer, longreadLessonId } from '../fixtures/longread-editor.js';
import { longreadFileServer } from '../fixtures/longread-files.js';

const types = { timeline: 'Таймлайн', flashcards: 'Флеш-карточки', markedimage: 'Маркированное изображение', imagetext: 'Текст на изображении', linkpreview: 'Ссылка с превью', dialogue: 'Диалог' };

test('PR 556: the six new blocks are added, valid from the start and saved', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  for (const type of Object.keys(types)) {
    await addLongreadBlock(page, type);
  }
  await expect.poll(() => server.snapshot().chapters[1]!.blocks.map((block) => block.type)).toEqual(Object.keys(types));
  const [timeline, flashcards] = server.snapshot().chapters[1]!.blocks;
  expect(timeline!.content).toMatchObject({ orientation: 'vertical', events: [{ label: 'Дата 1' }, { label: 'Дата 2' }] });
  expect(flashcards!.content).toMatchObject({ perRow: 3, cards: [{ front: 'Вопрос 1', back: 'Ответ 1' }, { front: 'Вопрос 2' }] });
});

test('PR 556: an author edits a timeline and flash cards, and a card flips by button', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'flashcards');
  await page.getByLabel('Лицевая сторона', { exact: true }).first().fill('Что делать при тревоге?');
  await page.getByLabel('Оборотная сторона', { exact: true }).first().fill('Остановить работу');
  await page.getByRole('button', { name: 'Добавить карточку', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[1]!.blocks[0]?.content).toMatchObject({ cards: [{ front: 'Что делать при тревоге?', back: 'Остановить работу' }, {}, { front: 'Вопрос 3' }] });
  // The settings hold only the fields; the chosen block on the page is the live one, so the card turns over there.
  await expect(page.locator('#lr-block-settings button.lv-card')).toHaveCount(0);
  const card = page.locator('.lr-canvas button.lv-card').first();
  await expect(card).toContainText('Что делать при тревоге?');
  await card.click(); await expect(card).toHaveAttribute('aria-pressed', 'true'); await expect(card).toContainText('Остановить работу');
});

test('PR 556: a link preview is fetched by the server and a refused address shows an error', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.route(`**/api/v1/lessons/${longreadLessonId}/longread/link-preview`, (route) => {
    const { url } = route.request().postDataJSON() as { url: string };
    return new URL(url).hostname === 'news.example.com' ? route.fulfill({ json: { url, title: 'Новости цеха', description: 'Свежие правила', siteName: 'Example', imageUrl: null } }) : route.fulfill({ status: 400, json: { message: 'Only public HTTPS addresses are supported' } });
  });
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'linkpreview');
  await page.getByLabel('Адрес страницы (только https)').fill('https://10.0.0.1/admin');
  await page.getByRole('button', { name: 'Получить превью', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось получить превью');
  await page.getByLabel('Адрес страницы (только https)').fill('https://news.example.com/a');
  await page.getByRole('button', { name: 'Получить превью', exact: true }).click();
  await expect(page.locator('.lr-canvas a.lv-link')).toContainText('Новости цеха');
  await expect.poll(() => server.snapshot().chapters[1]!.blocks[0]?.content).toMatchObject({ url: 'https://news.example.com/a', title: 'Новости цеха' });
});

test('PR 594: the four showing blocks are added valid from the start and edited', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  const blocks = () => server.snapshot().chapters[1]!.blocks;
  await addLongreadBlock(page, 'gallery');
  await expect.poll(() => blocks()[0]?.content).toMatchObject({ layout: 'grid', items: [{ fileId: null }] });
  await page.getByRole('button', { name: 'Добавить картинку', exact: true }).click();
  await expect.poll(() => (blocks()[0]!.content as { items: unknown[] }).items.length).toBe(2);
  await addLongreadBlock(page, 'beforeafter');
  await expect.poll(() => blocks()[1]?.content).toMatchObject({ start: 50, before: { fileId: null }, after: { fileId: null } });
  await addLongreadBlock(page, 'counters');
  await expect.poll(() => blocks()[2]?.content).toMatchObject({ items: [{ kind: 'number', label: 'Показатель 1' }] });
  await page.getByRole('button', { name: 'Добавить показатель', exact: true }).click();
  await page.getByLabel('Вид показателя').last().selectOption('ring');
  await page.getByLabel('Значение', { exact: true }).last().fill('75');
  await expect.poll(() => (blocks()[2]!.content as { items: { kind: string; value: number }[] }).items.at(-1)).toMatchObject({ kind: 'ring', value: 75 });
  await addLongreadBlock(page, 'stepsimage');
  await expect.poll(() => blocks()[3]?.content).toMatchObject({ steps: [{ title: 'Шаг 1' }, { title: 'Шаг 2' }, { title: 'Шаг 3' }] });
  await page.getByRole('button', { name: 'Добавить шаг', exact: true }).click();
  await expect.poll(() => (blocks()[3]!.content as { steps: unknown[] }).steps.length).toBe(4);
});

test('a mark is put and moved right on the picture of the page', async ({ page }) => {
  const server = await longreadFileServer().editor(page, { empty: true });
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'markedimage');
  const settings = page.locator('#lr-block-settings, .lr-block-fields');
  await settings.getByRole('button', { name: 'Выбрать из загруженных', exact: true }).click();
  await settings.getByRole('button', { name: /equipment\.png/ }).first().click();
  // The picture is on the page once, not once more among the settings.
  await expect(settings.locator('.lv-marked, .lv-stage')).toHaveCount(0);
  const stage = page.locator('.lr-canvas .lv-placer'), picture = stage.locator('img');
  await expect.poll(() => picture.evaluate((node) => (node as HTMLImageElement).naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  await picture.scrollIntoViewIfNeeded();
  const box = (await stage.boundingBox())!;
  await stage.click({ position: { x: box.width * 0.25, y: box.height * 0.5 } });
  const markers = () => (server.snapshot().chapters[1]!.blocks[0]?.content as { markers: { x: number; y: number }[] } | undefined)?.markers ?? [];
  await expect.poll(() => markers().length).toBe(1);
  expect(markers()[0]!.x).toBeCloseTo(25, 0);
  const dot = stage.getByRole('button').first(), from = (await dot.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, from.y + from.height / 2, { steps: 4 }); await page.mouse.up();
  await expect.poll(() => markers()[0]!.x).toBeGreaterThan(60);
  expect(markers()).toHaveLength(1);
});
