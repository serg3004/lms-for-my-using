import { AxeBuilder } from '@axe-core/playwright';
import { expect, request as playwrightRequest, test, type Page } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';
import { longreadReaderServer } from '../fixtures/longread-reader.js';

const API = 'http://127.0.0.1:3000/api/v1';

/** An empty sheet and an empty test of the test's own. */
async function ownMaterials(stamp: number) {
  const api = await playwrightRequest.newContext();
  const credentials = { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' };
  let login = await api.post(`${API}/auth/login`, { data: credentials });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: credentials });
  }
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const id = async (path: string, data: object) => {
    const created = await api.post(`${API}${path}`, { headers, data: { organizationId: session.user.organizationId, ...data } });
    expect(created.ok(), await created.text()).toBeTruthy();
    return (((await created.json()).data ?? await created.json()) as { id: string }).id;
  };
  const sheet = await id('/checklists', { title: `E2E инструменты ${stamp}` });
  const quiz = await id('/assessments', { title: `E2E инструменты ${stamp}`, slug: `e2e-tools-${stamp}` });
  await api.dispose();
  return { sheet, quiz };
}

async function accessible(page: Page) {
  const scan = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
}

/** Stage 28.11, part 1б: templates, export, search of actions and emoji in the studio editors. */
test('the studio editors take templates, give a copy, find actions and put emoji', async ({ page }) => {
  test.setTimeout(150_000);
  const { sheet, quiz } = await ownMaterials(Date.now());
  await loginAsDemoAdmin(page);

  await page.goto(`/admin/checklists?checklistId=${sheet}`);
  const structure = page.getByRole('complementary', { name: 'Панель добавления' }).getByRole('listitem');
  await page.getByRole('button', { name: 'Шаблоны' }).click();
  const templates = page.getByRole('dialog', { name: 'Шаблоны' });
  await accessible(page);
  await templates.getByRole('button', { name: /Открытие смены/ }).click();
  await expect(templates).toBeHidden();
  // Two sections and five items.
  await expect(structure).toHaveCount(7);

  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Поиск по всему' });
  await search.getByRole('option', { name: 'Добавить: Пункт', exact: true }).click();
  await expect(structure).toHaveCount(8);

  const name = page.getByRole('textbox', { name: 'Название', exact: true }).first();
  await name.click();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: 'Эмодзи' }).click();
  await accessible(page);
  await page.getByRole('dialog', { name: 'Эмодзи' }).getByRole('button', { name: '😀' }).click();
  await expect(name).toContainText('😀');

  await page.getByRole('button', { name: 'Экспорт' }).click();
  const exported = page.getByRole('dialog', { name: 'Экспорт' });
  await accessible(page);
  await expect(exported.getByRole('textbox', { name: 'Содержимое в формате JSON' })).toHaveValue(/"format": "lms-checklist"[\s\S]*Аварийные выходы свободны/);
  await exported.getByRole('button', { name: 'Закрыть' }).click();

  await page.goto(`/admin/assessments/${quiz}/edit`);
  await page.getByRole('button', { name: 'Шаблоны' }).click();
  await page.getByRole('dialog', { name: 'Шаблоны' }).getByRole('button', { name: /Инструктаж по безопасности/ }).click();
  await expect(page.getByRole('dialog', { name: 'Шаблоны' })).toBeHidden();
  await page.getByRole('button', { name: 'Экспорт' }).click();
  const source = page.getByRole('dialog', { name: 'Экспорт' }).getByRole('textbox', { name: 'Содержимое в формате JSON' });
  await expect(source).toHaveValue(/Что сделать первым, если вы увидели пожар\?/);
  // Loading the copy back doubles the questions.
  await page.getByRole('dialog', { name: 'Экспорт' }).getByRole('button', { name: 'Загрузить' }).click();
  await page.getByRole('button', { name: 'Экспорт' }).click();
  expect(((await source.inputValue()).match(/"type":/g) ?? []).length).toBeGreaterThanOrEqual(6);
});

/** A longread of the test's own, with the longread feature switched on for the demo organization. */
async function ownLongread(stamp: number) {
  const api = await playwrightRequest.newContext();
  const credentials = { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' };
  let login = await api.post(`${API}/auth/login`, { data: credentials });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: credentials });
  }
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try { await prisma.organization.update({ where: { id: session.user.organizationId }, data: { longreadEnabled: true } }); } finally { await prisma.$disconnect(); }
  const created = await api.post(`${API}/longreads`, { headers: { Authorization: `Bearer ${session.accessToken}` }, data: { title: `E2E фильм ${stamp}` } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = ((await created.json()).data ?? await created.json()) as { id: string };
  await api.dispose();
  return id;
}

/** Stage 28.11, part 1б: the head of a longread takes a template, plays it as a video and builds a checklist. */
test('a longread takes a template, plays as a video and becomes a checklist', async ({ page }) => {
  test.setTimeout(150_000);
  const id = await ownLongread(Date.now());
  // A scene fades in; with reduced motion the accessibility scan sees its final colours.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginAsDemoAdmin(page);
  await page.goto(`/admin/longreads/${id}`);

  await page.getByRole('button', { name: 'Шаблоны', exact: true }).click();
  await page.getByRole('tabpanel').getByRole('button', { name: 'Правила безопасности' }).click();

  // The head buttons fit a phone.
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole('button', { name: 'Видео из лонгрида' }).click();
  const film = page.getByRole('dialog', { name: 'Видео из лонгрида' });
  await accessible(page);
  await film.getByRole('checkbox', { name: 'Озвучка голосом' }).uncheck();
  await film.getByRole('button', { name: 'Смотреть' }).click();
  await expect(film.getByRole('status')).toContainText('Сцена 1 из');
  await film.getByRole('button', { name: 'Дальше' }).click();
  await film.getByRole('button', { name: 'Дальше' }).click();
  await film.getByRole('button', { name: 'Пауза' }).click();
  await expect(film.getByRole('status')).toContainText('Сцена 3 из');
  await accessible(page);
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await film.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 720 });
  await film.getByRole('button', { name: 'Закрыть' }).click();
  await expect(film).toBeHidden();

  await page.getByRole('button', { name: 'Авто-сборка' }).click();
  const auto = page.getByRole('dialog', { name: 'Авто-сборка' });
  await accessible(page);
  // The checklists page takes the id out of the address as soon as it opens the sheet, so the move is watched from before the press.
  const opened = page.waitForURL(/\/admin\/checklists\?checklistId=/);
  await auto.getByRole('button', { name: /Собрать чек-лист/ }).click();
  await opened;
});

/** Stage 28.11, part 1б: a reaction block is put into a longread, published and pressed by a reader. */
test('a reader presses a reaction and it is kept', async ({ page }) => {
  test.setTimeout(150_000);
  const id = await ownLongread(Date.now());
  await loginAsDemoAdmin(page);
  await page.goto(`/admin/longreads/${id}`);
  page.setDefaultTimeout(20_000);
  await page.getByRole('button', { name: 'Добавить блок' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Реакция', exact: true }).click();
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Опубликовать версию' }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: /Опубликовать/ });
  await confirm.click();
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30_000 });

  await page.goto(`/learn/longreads/${id}`);
  const reaction = page.getByRole('group', { name: 'Как вам этот раздел?' });
  await reaction.getByRole('button', { name: '👍' }).click();
  await expect(reaction.getByRole('button', { name: /👍/ })).toContainText('1');
  await page.reload();
  await expect(reaction.getByRole('button', { name: /👍/ })).toHaveAttribute('aria-pressed', 'true');
  const scan = await new AxeBuilder({ page }).include('.lv-reaction').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id }) => id)).toEqual([]);
  await page.screenshot({ path: 'test-results/reaction.png' });
});

/** Stage 28.11, part 2: a chart, a diagram, cards with icons and a 360° look are put into a longread, published and read. */
test('a reader sees the chart, the diagram and the cards of a published longread', async ({ page }) => {
  test.setTimeout(150_000);
  const id = await ownLongread(Date.now());
  await loginAsDemoAdmin(page);
  await page.goto(`/admin/longreads/${id}`);
  page.setDefaultTimeout(20_000);
  for (const name of ['Диаграмма', 'Схема', 'Карточки со значками']) {
    await page.getByRole('button', { name: 'Добавить блок' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).first().click();
  }
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'test-results/graphics-editor.png', fullPage: true });
  await page.getByRole('button', { name: 'Опубликовать версию' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Опубликовать/ }).click();
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30_000 });

  await page.goto(`/learn/longreads/${id}`);
  await expect(page.locator('.lg-chart')).toBeVisible();
  await expect(page.locator('.lg-diagram')).toBeVisible();
  await expect(page.locator('.lg-cards')).toBeVisible();
  const scan = await new AxeBuilder({ page }).include('.lg-chart').include('.lg-diagram').include('.lg-cards').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: 'test-results/graphics-reader.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/graphics-phone.png', fullPage: true });
});

/** A photo of a place for the tests: coloured walls every quarter of the turn. */
async function wallsPhoto(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1440; canvas.height = 720;
    const pen = canvas.getContext('2d')!;
    ['#2563eb', '#16a34a', '#d97706', '#9333ea'].forEach((colour, index) => { pen.fillStyle = colour; pen.fillRect(index * 360, 0, 360, 720); pen.fillStyle = '#fff'; pen.font = '80px sans-serif'; pen.fillText(`Стена ${index + 1}`, index * 360 + 60, 380); });
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return Buffer.from(data, 'base64');
}

/** Which wall is seen in the middle of the view: the nearest of the four colours (a screenshot shifts them a little). */
async function middle(page: Page, selector: string) {
  const shot = (await page.locator(selector).screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const pen = canvas.getContext('2d')!; pen.drawImage(image, 0, 0);
    const [red, green, blue] = pen.getImageData(Math.floor(image.width / 2) + 8, Math.floor(image.height * 0.2), 1, 1).data;
    const walls = { blue: [37, 99, 235], green: [22, 163, 74], orange: [217, 119, 6], violet: [147, 51, 234] };
    const far = ([r, g, b]: number[]) => Math.hypot(red! - r!, green! - g!, blue! - b!);
    return Object.entries(walls).sort((left, right) => far(left[1]) - far(right[1]))[0]![0];
  }, shot);
}

/* The file storage is synthetic here, as in longread-files.spec.ts: this job runs without one. */
test('a reader looks around a 360° photo, turns it and opens a point', async ({ page }) => {
  const scene = { id: mediaId(30), title: 'Склад', fileId: mediaId(2), alt: 'Комната с цветными стенами', points: [{ id: mediaId(31), yaw: 0, pitch: 0, label: 'Огнетушитель', text: 'Проверьте давление', target: null }] };
  const files = longreadFileServer(), server = longreadReaderServer();
  server.draft.chapters[0]!.blocks = [{ id: mediaId(12), type: 'panorama', schemaVersion: 1, known: true, title: null, hidden: false, content: { scenes: [scene], caption: '' } }];
  await server.attach(page, { beforeNavigate: async () => {
    await files.install(page);
    let walls: Buffer | null = null;
    await page.route(`**/mock-longread-files/${mediaId(2)}.png`, async (route) => { walls ??= await wallsPhoto(page); await route.fulfill({ contentType: 'image/png', body: walls }); });
  } });
  const view = page.locator('.lg-pano__view');
  await expect(view.locator('canvas')).toBeVisible();
  // Straight ahead is the middle of the photo, where the third wall (orange) begins; turned left it is the green one.
  await expect.poll(() => middle(page, '.lg-pano__view')).toBe('orange');
  await page.getByRole('button', { name: 'Влево' }).click();
  await page.getByRole('button', { name: 'Влево' }).click();
  await expect.poll(() => middle(page, '.lg-pano__view')).toBe('green');
  await view.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await view.getByRole('button', { name: '● Огнетушитель' }).click();
  await expect(page.locator('.lg-pano__panel')).toContainText('Проверьте давление');
  const scan = await new AxeBuilder({ page }).include('.lg-pano').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: 'test-results/panorama-reader.png' });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(view.locator('canvas')).toBeVisible();
  await view.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/panorama-phone.png' });
});

test('an author adds a 360° photo and puts a point on it', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page, { empty: true });
  // A longread opened through a course says what it is at the top, not «Задание».
  await expect(page.getByRole('navigation', { name: 'Хлебные крошки' }).getByRole('listitem').last()).toHaveText('Лонгрид');
  await page.getByRole('button', { name: 'Добавить блок' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Обзор на фото 360°', exact: true }).first().click();
  await page.getByLabel('Загрузить или заменить изображение').last().setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await wallsPhoto(page) });
  await expect.poll(() => files.uploaded.length).toBe(1);
  await page.getByLabel('Альтернативный текст', { exact: true }).last().fill('Комната с цветными стенами');
  await page.getByRole('button', { name: 'Добавить точку' }).click();
  await expect.poll(() => JSON.stringify(server.snapshot().chapters[0]!.blocks.at(-1)!.content)).toContain('"points":[{');
  await page.screenshot({ path: 'test-results/panorama-editor.png', fullPage: true });
});

/** Stage 28.11, part 1б: the level and badges of a person open from the studio. */
test('the studio shows the level and badges', async ({ page }) => {
  await loginAsDemoAdmin(page);
  await page.goto('/admin/assessments');
  const { quiz } = await ownMaterials(Date.now());
  await page.goto(`/admin/assessments/${quiz}/edit`);
  await page.getByRole('button', { name: 'Достижения' }).click();
  const dialog = page.getByRole('dialog', { name: 'Достижения' });
  await expect(dialog).toContainText(/Уровень \d/);
  await expect(dialog.getByRole('listitem')).toHaveCount(8);
  await accessible(page);
  await page.screenshot({ path: 'test-results/achievements.png' });
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
});

test('an author takes an illustration and a picture of another longread from the library', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page, { empty: true });
  await page.route(/\/longread\/files\?kind=image&scope=library$/, (route) => route.fulfill({ json: [{ id: mediaId(40), fileName: 'stock.png', mimeType: 'image/png', sizeBytes: 200, scanStatus: 'available', longreadId: mediaId(41), longreadTitle: 'Склад' }] }));
  await page.route(`**/api/v1/longreads/${mediaId(41)}/files/${mediaId(40)}/**`, async (route) => {
    if (route.request().url().endsWith('/content')) return route.fulfill({ contentType: 'image/png', body: await wallsPhoto(page) });
    return route.fulfill({ json: { url: `http://127.0.0.1:5173/mock-longread-files/${mediaId(40)}.png`, expiresIn: 300, fileName: 'stock.png', mimeType: 'image/png', sizeBytes: 200 } });
  });
  const add = async (name: string) => {
    await page.getByRole('button', { name: 'Добавить блок' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).first().click();
  };
  await add('Иллюстрация');
  await page.getByRole('list', { name: 'Иллюстрации' }).getByRole('button', { name: 'Огнетушитель' }).click();
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks.at(-1)!.content as { art: string }).art).toBe('fire');
  await add('Обзор на фото 360°');
  await page.getByRole('button', { name: 'Иллюстрации', exact: true }).last().click();
  await page.getByRole('button', { name: 'Склад', exact: true }).last().click();
  await expect.poll(() => files.uploaded.length).toBe(1);
  await page.getByRole('button', { name: 'Из всех лонгридов' }).last().click();
  await page.getByRole('button', { name: /stock\.png/ }).click();
  await expect.poll(() => files.uploaded.length).toBe(2);
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks.at(-1)!.content as { scenes?: { fileId: string }[] }).scenes?.[0]?.fileId).toBe(files.uploaded[1]);
  const scan = await new AxeBuilder({ page }).include('.lg-library').include('.lg-artwork').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.getByRole('button', { name: 'Иллюстрации', exact: true }).last().click();
  await page.screenshot({ path: 'test-results/library.png', fullPage: true });
});

test('a ready style lays out the longread and loads its own fonts', async ({ page }) => {
  const server = longreadReaderServer();
  for (const [layout, name] of [['magazine', 'style-magazine'], ['cards', 'style-cards'], ['focus', 'style-focus']] as const) {
    server.draft.settings.theme = { accent: '#A84300', layout, headingFont: { kind: 'preset', preset: 'montserrat' }, bodyFont: { kind: 'preset', preset: 'literata' }, pageBackground: '#FFF8EE', textColor: '#2E2418', headingColor: '#7A4100' };
    if (layout === 'magazine') await server.attach(page); else await page.reload();
    await expect(page.locator(`.longread-reader.lr-layout-${layout}, .lr-layout-${layout}`).first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => [...document.fonts].filter((font) => font.status === 'loaded' && font.family.startsWith('lr-f-')).map((font) => font.family))).toContain('lr-f-literata');
    const scan = await new AxeBuilder({ page }).include('.lr-chapter-body').withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
    await page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(page.locator('.lr-chapter-body')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test('an author chooses list signs, a divider and the photo of a quoted person', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page, { empty: true });
  const blocks = () => server.snapshot().chapters[0]!.blocks;
  const add = async (name: string) => {
    await page.getByRole('button', { name: 'Добавить блок' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).first().click();
  };
  await add('Разделитель');
  await page.getByRole('button', { name: /Разделитель$/ }).last().click();
  await page.getByLabel('Вид разделителя').selectOption('wave');
  await expect.poll(() => (blocks().at(-1)!.content as { style?: string }).style).toBe('wave');
  await page.keyboard.press('Escape');
  await add('Цитата');
  await page.getByRole('button', { name: 'Иллюстрации', exact: true }).click();
  await page.getByRole('button', { name: 'Команда', exact: true }).click();
  await expect.poll(() => (blocks().at(-1)!.content as { photo?: { fileId: string } }).photo?.fileId).toBe(files.uploaded[0]);
  await page.keyboard.press('Escape');
  await page.locator('.lr-block-label').filter({ hasText: 'Список' }).first().click();
  await page.getByLabel('Значок пункта').selectOption('check');
  await expect.poll(() => blocks().some((block) => (block.content as { marker?: string }).marker === 'check')).toBe(true);
});

test('a reader sees list signs, shaped dividers and the photo of a quoted person', async ({ page }) => {
  const files = longreadFileServer(), server = longreadReaderServer();
  const words = (text: string) => [{ text }];
  const block = (id: number, type: string, content: Record<string, unknown>) => ({ id: mediaId(id), type, schemaVersion: 1, known: true, title: null, hidden: false, content });
  server.draft.chapters[0]!.blocks = [
    block(20, 'list', { ordered: false, marker: 'check', items: [{ level: 1, runs: words('Каска надета') }, { level: 1, runs: words('Жилет застёгнут') }] }),
    block(21, 'divider', { style: 'wave' }), block(22, 'divider', { style: 'dots' }), block(23, 'divider', { style: 'slant' }),
    block(24, 'quote', { runs: words('Сначала безопасность, потом работа.'), caption: 'Алексей, мастер участка', photo: { fileId: mediaId(2) } }),
  ];
  await server.attach(page, { beforeNavigate: () => files.install(page) });
  await expect(page.locator('ul.lr-marker-check')).toBeVisible();
  await expect(page.locator('.lr-quote-author img')).toBeVisible();
  const scan = await new AxeBuilder({ page }).include('.lr-chapter-body').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: 'test-results/variants.png', fullPage: true });
});

test('an author turns and crops a picture without leaving the editor', async ({ page }) => {
  const files = longreadFileServer(), server = await files.editor(page);
  await page.locator('.lr-block-label').filter({ hasText: 'Изображение' }).first().click();
  await page.getByRole('button', { name: 'Обрезать и повернуть' }).click();
  const dialog = page.getByRole('dialog', { name: 'Обрезка и поворот' });
  await expect(dialog.getByRole('button', { name: 'Сохранить картинку' })).toBeDisabled();
  await dialog.getByRole('button', { name: '↻ Повернуть вправо' }).click();
  const canvas = dialog.getByRole('img', { name: /Предпросмотр/ }), box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.7, { steps: 5 });
  await page.mouse.up();
  await expect(dialog.getByLabel('Отрезать слева, %')).toHaveValue('20');
  const scan = await new AxeBuilder({ page }).include('.lg-crop').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: 'test-results/crop.png' });
  await dialog.getByRole('button', { name: 'Сохранить картинку' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[0]!.content as { fileId?: string }).fileId).toBe(files.uploaded[0]);
  expect((files.batches[0] as { fileName: string }[])[0]!.fileName).toBe('equipment-crop.png');
});

test('an author starts a longread from a ready-made template with pictures and visual blocks', async ({ page }) => {
  test.setTimeout(150_000);
  await loginAsDemoAdmin(page);
  await page.goto('/admin/longreads');
  page.setDefaultTimeout(20_000);
  await page.getByRole('tab', { name: 'Шаблоны' }).click();
  await expect(page.getByRole('row', { name: /Информационная безопасность/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/templates-tab.png', fullPage: true });
  await page.getByRole('row', { name: /Онбординг/ }).getByRole('button').first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Название').fill(`Шаблон ${Date.now()}`);
  await expect(dialog.getByRole('radio', { name: /Онбординг/ })).toBeChecked();
  await page.screenshot({ path: 'test-results/templates-dialog.png' });
  await dialog.getByRole('button', { name: /Создать и открыть/ }).click();
  await expect(page).toHaveURL(/\/admin\/longreads\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').pop()!;
  await page.getByRole('button', { name: 'Опубликовать версию' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Опубликовать/ }).click();
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30_000 });
  await page.goto(`/learn/longreads/${id}`);
  await expect(page.getByText('Приветствие нового коллеги').or(page.getByRole('img', { name: 'Приветствие нового коллеги' }))).toBeVisible();
  const scan = await new AxeBuilder({ page }).include('.lr-chapter-body').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: 'test-results/template-reader.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
