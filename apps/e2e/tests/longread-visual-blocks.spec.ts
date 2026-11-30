import { expect, test } from '@playwright/test';
import { longreadEditorServer, longreadLessonId } from '../fixtures/longread-editor.js';

const types = { timeline: 'Таймлайн', flashcards: 'Флеш-карточки', markedimage: 'Маркированное изображение', imagetext: 'Текст на изображении', linkpreview: 'Ссылка с превью', dialogue: 'Диалог' };

test('PR 556: the six new blocks are added, valid from the start and saved', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  for (const type of Object.keys(types)) {
    await page.getByLabel('Тип нового блока', { exact: true }).selectOption(type);
    await page.getByRole('button', { name: 'Добавить блок', exact: true }).click();
  }
  await expect.poll(() => server.snapshot().chapters[1]!.blocks.map((block) => block.type)).toEqual(Object.keys(types));
  const [timeline, flashcards] = server.snapshot().chapters[1]!.blocks;
  expect(timeline!.content).toMatchObject({ orientation: 'vertical', events: [{ label: 'Дата 1' }, { label: 'Дата 2' }] });
  expect(flashcards!.content).toMatchObject({ perRow: 3, cards: [{ front: 'Вопрос 1', back: 'Ответ 1' }, { front: 'Вопрос 2' }] });
});

test('PR 556: an author edits a timeline and flash cards, and a card flips by button', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await page.getByLabel('Тип нового блока', { exact: true }).selectOption('flashcards');
  await page.getByRole('button', { name: 'Добавить блок', exact: true }).click();
  await page.getByLabel('Лицевая сторона', { exact: true }).first().fill('Что делать при тревоге?');
  await page.getByLabel('Оборотная сторона', { exact: true }).first().fill('Остановить работу');
  await page.getByRole('button', { name: 'Добавить карточку', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[1]!.blocks[0]?.content).toMatchObject({ cards: [{ front: 'Что делать при тревоге?', back: 'Остановить работу' }, {}, { front: 'Вопрос 3' }] });
  const card = page.locator('button.lv-card').first();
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
  await page.getByLabel('Тип нового блока', { exact: true }).selectOption('linkpreview');
  await page.getByRole('button', { name: 'Добавить блок', exact: true }).click();
  await page.getByLabel('Адрес страницы (только https)').fill('https://10.0.0.1/admin');
  await page.getByRole('button', { name: 'Получить превью', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось получить превью');
  await page.getByLabel('Адрес страницы (только https)').fill('https://news.example.com/a');
  await page.getByRole('button', { name: 'Получить превью', exact: true }).click();
  await expect(page.locator('a.lv-link')).toContainText('Новости цеха');
  await expect.poll(() => server.snapshot().chapters[1]!.blocks[0]?.content).toMatchObject({ url: 'https://news.example.com/a', title: 'Новости цеха' });
});
