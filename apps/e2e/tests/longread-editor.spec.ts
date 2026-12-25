import { expect, test } from '@playwright/test';
import { openMore } from '../fixtures/longread-panel.js';
import { mockLongreadPreview } from '../fixtures/longread-reader.js';
import { fillRich } from '../fixtures/rich-fill.js';
import { addLongreadBlock, longreadGallery, longreadCompositeFixture, longreadCourseId, longreadEntityId, longreadEditorServer, longreadFixture, longreadLessonId } from '../fixtures/longread-editor.js';

test('creating a longread from the lesson form opens its draft editor', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.route('**/api/v1/courses?*', (route) => route.fulfill({ json: { items: [{ id: longreadCourseId, organizationId: 'org', title: 'Безопасность', slug: 'safety', status: 'draft' }], total: 1 } }));
  await page.route('**/api/v1/lessons?*', (route) => route.fulfill({ json: { items: [], page: 1, pageSize: 20, total: 0, typeCounts: { all: 0 } } }));
  await page.route('**/api/v1/library-folders?*', (route) => route.fulfill({ json: { folders: [], rootItemCount: 0, itemCount: 0 } }));
  let input: Record<string, unknown> | null = null;
  await page.route(`**/api/v1/courses/${longreadCourseId}/lessons`, (route) => { input = route.request().postDataJSON(); return route.fulfill({ json: { id: longreadLessonId } }); });
  await page.goto('/admin/lessons');
  await page.getByRole('button', { name: 'Создать', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Задание', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Название задания/).fill('Безопасная работа');
  await dialog.getByRole('button', { name: 'Лонгрид', exact: true }).click();
  await dialog.getByRole('button', { name: 'Создать задание', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/lessons/${longreadLessonId}/longread$`));
  await expect(page.locator('.tiptap:not(.admin-textarea)')).toBeVisible(); expect(input).toMatchObject({ type: 'longread', status: 'draft' });
});

test('creates H1-H3, quote, note, divider and code with their properties', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  for (const type of ['heading', 'quote', 'note', 'divider', 'code']) {
    await addLongreadBlock(page, type);
    if (type === 'heading') {
      await page.getByRole('textbox', { name: 'Текст', exact: true }).fill('Правила');
      for (const level of ['1', '3', '2']) await page.getByLabel('Уровень заголовка', { exact: true }).selectOption(level);
    }
    if (type === 'quote') { await page.getByRole('textbox', { name: 'Текст', exact: true }).fill('Сначала безопасность'); await fillRich(page, page.getByRole('textbox', { name: 'Автор цитаты', exact: true }), 'Инструктор'); }
    if (type === 'note') { await page.getByRole('textbox', { name: 'Текст', exact: true }).fill('Проверьте питание'); await page.getByLabel('Вид заметки', { exact: true }).selectOption('warning'); }
    if (type === 'code') { await page.getByLabel('Текст кода', { exact: true }).fill('print("safe")'); await page.getByLabel('Язык кода', { exact: true }).fill('python'); }
  }
  await expect.poll(() => server.snapshot().chapters[1]!.blocks.at(-1)?.content.language).toBe('python');
  const blocks = server.snapshot().chapters[1]!.blocks;
  expect(blocks.map((block) => block.type)).toEqual(['heading', 'quote', 'note', 'divider', 'code']);
  expect(blocks[0]!.content).toMatchObject({ level: 2, runs: [{ text: 'Правила' }] });
  expect(blocks[1]!.content).toMatchObject({ caption: expect.stringContaining('Инструктор') });
  expect(blocks[2]!.content).toMatchObject({ tone: 'warning' });
  await page.reload(); await expect(page.getByRole('navigation', { name: 'Главы', exact: true })).toBeVisible();
});

test('block names, visibility, duplication and movement persist with new identities', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.locator('.lr-block-label').first().click();
  const properties = page.getByRole('complementary', { name: 'Свойства блока', exact: true });
  await properties.getByLabel('Название блока', { exact: true }).fill('Инструкция');
  const actions = page.getByRole('button', { name: 'Действия с блоком «Инструкция»', exact: true });
  await actions.click();
  await page.getByRole('menuitem', { name: 'Скрыть', exact: true }).click();
  await actions.click();
  await page.getByRole('menuitem', { name: 'Создать копию', exact: true }).click();
  await properties.getByLabel('Переместить в главу', { exact: true }).selectOption(longreadFixture.chapters[1]!.id);
  await expect.poll(() => server.snapshot().chapters[1]!.blocks.length).toBe(1);
  const original = server.snapshot().chapters[0]!.blocks[0]!, copy = server.snapshot().chapters[1]!.blocks[0]!;
  expect(copy.id).not.toBe(original.id); expect(copy.content).toEqual(original.content); expect(copy).toMatchObject({ title: 'Инструкция', hidden: true });
});

test('unknown block content is preserved without rendering active HTML', async ({ page }) => {
  const draft = structuredClone(longreadFixture);
  const content = { html: '<iframe srcdoc="<script>attack()</script>"></iframe>', data: { text: 'opaque' } };
  draft.chapters[0]!.blocks.push({ id: '38300000-0000-4000-8000-000000000008', type: 'future_widget', schemaVersion: 9, known: false, title: null, hidden: false, content });
  const server = longreadEditorServer(draft); await server.attach(page);
  await expect(page.getByText('Этот тип или версия блока пока не поддерживается.', { exact: false })).toBeVisible();
  await expect(page.locator('.lr-editor iframe')).toHaveCount(0);
  await page.getByLabel('Название главы', { exact: true }).fill('Новая вводная');
  await expect.poll(() => server.snapshot().revision).toBe(2);
  expect(server.snapshot().chapters[0]!.blocks[3]!.content).toEqual(content);
});

test('two chapters, formatting, three list levels and code survive closing and reopening', async ({ page, context }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByLabel('Название главы', { exact: true }).fill('Введение и правила');
  await expect(page.locator('.lr-save-status')).toContainText('Сохранено');
  await expect.poll(() => server.writes.length).toBe(1);
  const saved = server.snapshot();
  await page.close(); const reopened = await context.newPage(); await server.attach(reopened);
  await expect(reopened.getByLabel('Название главы', { exact: true })).toHaveValue('Введение и правила');
  expect(server.snapshot()).toEqual(saved);
  expect(saved.chapters).toHaveLength(2);
  expect(saved.chapters[0]!.blocks[0]!.content).toEqual({ runs: [{ text: 'Безопасная работа', bold: true }, { text: ' начинается с подготовки. ' }, { text: 'Инструкция', italic: true, underline: true, href: 'https://example.invalid/guide' }] });
  expect(saved.chapters[0]!.blocks[1]!.content.items).toMatchObject([{ level: 1 }, { level: 2 }, { level: 3 }]);
  await reopened.getByRole('button', { name: '3. Код', exact: true }).click();
  await expect(reopened.getByLabel('Текст кода', { exact: true })).toHaveValue('const ready = true;\n// Код остаётся текстом');
});

test('rich editing, safe links and hostile paste stay structured and inert', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  const text = page.getByRole('textbox', { name: 'Текст', exact: true });
  await text.fill('Безопасный текст');
  const bold = page.getByRole('button', { name: 'Жирный', exact: true });
  await text.press('ControlOrMeta+a');
  if (await bold.getAttribute('aria-pressed') === 'true') await bold.click();
  await text.press('ControlOrMeta+a'); await bold.click();
  await expect(text.locator('strong')).toHaveText('Безопасный текст');
  await page.getByRole('button', { name: 'Ссылка', exact: true }).click();
  await page.getByLabel('Адрес ссылки', { exact: true }).fill('javascript:window.longreadAttack=1');
  await page.getByRole('button', { name: 'Применить', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Разрешены только');
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await text.focus(); await text.press('End');
  await text.evaluate((element) => {
    const data = new DataTransfer(); data.setData('text/html', '<p onclick="window.longreadAttack=1">Вставка<img src="x" onerror="window.longreadAttack=1"></p><script>window.longreadAttack=1</script><iframe srcdoc="bad"></iframe>');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(text).toContainText('Вставка');
  await expect(text.locator('script,iframe,img,[onclick],[onerror]')).toHaveCount(0);
  expect(await page.evaluate(() => 'longreadAttack' in window)).toBe(false);
  await expect.poll(() => server.snapshot().revision).toBeGreaterThan(1);
  const payload = JSON.stringify(server.snapshot().chapters[0]!.blocks[0]!.content);
  expect(payload).not.toMatch(/javascript:|onerror|onclick|<script|<iframe/);
});

test('list nesting stops at level three and pasted code is never executed', async ({ page }) => {
  const draft = structuredClone(longreadFixture);
  // A preceding sibling makes a fourth level structurally possible for ProseMirror;
  // the application must still reject Tab nesting beyond its own limit.
  (draft.chapters[0]!.blocks[1]!.content.items as { level: number; runs: { text: string }[] }[]).push({ level: 3, runs: [{ text: 'Проверить изоляцию' }] });
  const server = longreadEditorServer(draft); await server.attach(page);
  await page.getByRole('button', { name: '2. Список', exact: true }).click();
  const list = page.getByRole('textbox', { name: 'Текст', exact: true });
  await list.locator('li').last().click();
  await expect(page.getByRole('button', { name: 'Увеличить отступ', exact: true })).toBeDisabled();
  await list.press('Tab'); await list.press('Tab');
  expect(await list.locator('ul ul ul ul').count()).toBe(0);
  await page.getByRole('button', { name: '3. Код', exact: true }).click();
  await page.getByLabel('Текст кода', { exact: true }).fill('<script>window.codeAttack = true</script>');
  await expect.poll(() => server.snapshot().revision).toBeGreaterThan(1);
  expect(await page.evaluate(() => 'codeAttack' in window)).toBe(false);
  expect(server.snapshot().chapters[0]!.blocks[1]!.content.items).toMatchObject([{ level: 1 }, { level: 2 }, { level: 3 }, { level: 3 }]);
});

test('two windows conflict without overwriting; local edits can be copied and the current version reloaded', async ({ page, context }) => {
  const server = longreadEditorServer(); await server.attach(page);
  const second = await context.newPage(); await server.attach(second);
  await page.getByLabel('Название главы', { exact: true }).fill('Правка первого окна');
  await expect.poll(() => server.snapshot().revision).toBe(2);
  await second.getByLabel('Название главы', { exact: true }).fill('Мои правки второго окна');
  await expect(second.getByRole('alert')).toContainText('Документ изменён');
  expect(server.snapshot().chapters[0]!.title).toBe('Правка первого окна');
  await second.getByRole('button', { name: 'Скопировать мои правки', exact: true }).click();
  await expect(second.getByRole('dialog').locator('textarea')).toContainText('Мои правки второго окна');
  await second.getByRole('button', { name: 'Закрыть', exact: true }).click();
  second.once('dialog', (dialog) => dialog.accept());
  await second.getByRole('button', { name: 'Перезагрузить', exact: true }).click();
  await expect(second.getByLabel('Название главы', { exact: true })).toHaveValue('Правка первого окна');
});

test('chapter and block actions, keyboard reordering, confirmation, undo and redo', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  const chapterAction = async (name: string) => {
    await page.getByRole('button', { name: 'Действия с главой' }).click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };
  await chapterAction('Скрыть');
  await chapterAction('Создать копию');
  await expect(page.getByLabel('Название главы', { exact: true })).toHaveValue('Введение (копия)');
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: /2\. Введение \(копия\)/ }).press('Alt+ArrowUp');
  await chapterAction('Удалить');
  await page.getByRole('dialog').press('ControlOrMeta+z');
  await expect(page.locator('.lr-chapter-link')).toHaveCount(3);
  await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click();
  await chapterAction('Удалить');
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  await page.getByRole('button', { name: 'Повторить правку', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters.length).toBe(2);
  const names = server.snapshot().chapters.map((chapter) => chapter.title); expect(names).toEqual(['Введение', 'Практика']);
});

test('failed autosave retains edits and retry works, including typing during a request', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page); server.failNext(500);
  await page.getByLabel('Название главы', { exact: true }).fill('Сохранить после ошибки');
  await expect(page.getByRole('alert')).toContainText('Не удалось сохранить');
  server.pause(); await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.locator('.lr-save-status')).toContainText('Сохраняем');
  await page.getByLabel('Название главы', { exact: true }).fill('Правка во время сохранения'); server.resume();
  await expect.poll(() => server.snapshot().chapters[0]!.title).toBe('Правка во время сохранения');
  await expect(page.locator('.lr-save-status')).toContainText('Сохранено');
});

for (const locale of ['en', 'kk', 'zh'] as const) test(`editor controls are translated in ${locale}`, async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page, { locale });
  await expect(page.getByRole('button', { name: { en: 'Add chapter', kk: 'Тарау қосу', zh: '添加章节' }[locale], exact: true })).toBeVisible();
});

for (const denied of [403, 404]) test(`editor handles ${denied} without displaying draft content`, async ({ page }) => {
  await longreadEditorServer().attach(page, { denied });
  await expect(page.getByRole('alert')).toBeVisible(); await expect(page.locator('.tiptap:not(.admin-textarea)')).toHaveCount(0);
});

test('table: add row and column, merge and split cells keep every text after reload', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'table');
  const cell = (row: number, column: number) => page.getByRole('textbox', { name: `Ячейка: строка ${row}, столбец ${column}`, exact: true });
  await fillRich(page, cell(1, 1), 'A'); await fillRich(page, cell(1, 2), 'B'); await fillRich(page, cell(2, 1), 'C'); await fillRich(page, cell(2, 2), 'D');
  await page.getByRole('button', { name: 'Строка ниже', exact: true }).click();
  await page.getByRole('button', { name: 'Столбец справа', exact: true }).click();
  await cell(1, 1).focus();
  await page.getByRole('button', { name: 'Объединить с ячейкой справа', exact: true }).click();
  await expect(cell(1, 1)).toHaveText('A B');
  await expect(cell(1, 2)).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Закрепить первую строку' }).check();
  await expect.poll(() => (server.snapshot().chapters[1]!.blocks[0]?.content as { rows?: unknown[]; headerRow?: boolean } | undefined)?.headerRow === true && (server.snapshot().chapters[1]!.blocks[0]!.content as { rows: unknown[] }).rows.length === 4).toBe(true);
  const saved = server.snapshot().chapters[1]!.blocks[0]!.content as { columns: number; headerRow: boolean; rows: { cells: { runs: { text: string }[]; colSpan: number; covered: boolean }[] }[] };
  expect(saved.columns).toBe(4); expect(saved.headerRow).toBe(true);
  expect(saved.rows[0]!.cells[0]).toMatchObject({ colSpan: 2, runs: [{ text: 'A' }, { text: ' ' }, { text: 'B' }] });
  expect(saved.rows[0]!.cells[1]).toMatchObject({ covered: true, runs: [] });
  await page.reload();
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await expect(cell(1, 1)).toHaveText('A B');
  await cell(1, 1).focus();
  await page.getByRole('button', { name: 'Разъединить ячейку', exact: true }).click();
  await expect(cell(1, 1)).toHaveText('A B'); await expect(cell(1, 2)).toHaveText('');
  await expect(cell(2, 2)).toHaveText('D');
});

test('tabs convert to an accordion and back without losing order, titles or nested blocks', async ({ page }) => {
  const server = longreadEditorServer(longreadCompositeFixture()); await server.attach(page);
  const before = structuredClone(server.snapshot().chapters[0]!.blocks[1]!.content);
  await page.getByRole('button', { name: '2. Вкладки', exact: true }).click();
  await page.getByRole('button', { name: 'Преобразовать в аккордеон', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[1]!.type).toBe('accordion');
  await expect(page.getByLabel('Название', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Преобразовать во вкладки', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[1]!.type).toBe('tabs');
  expect(server.snapshot().chapters[0]!.blocks[1]!.content).toEqual(before);
});

test('nested blocks can be added to a tab and a column, a tab can be removed, and a copy gets new ids', async ({ page }) => {
  const server = longreadEditorServer(longreadCompositeFixture()); await server.attach(page);
  await page.getByRole('button', { name: '2. Вкладки', exact: true }).click();
  const tabs = page.getByRole('group', { name: 'Вкладки', exact: true });
  await tabs.getByRole('button', { name: '2. Работа', exact: true }).click();
  await page.getByRole('group', { name: 'Работа', exact: true }).getByRole('button', { name: 'Добавить вложенный блок' }).click();
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[1]!.content as { items: { blocks: unknown[] }[] }).items[1]!.blocks.length).toBe(2);
  await page.getByRole('button', { name: '3. Колонки', exact: true }).click();
  await page.getByRole('group', { name: 'Колонка 2', exact: true }).getByLabel('Тип вложенного блока').selectOption('divider');
  await page.getByRole('group', { name: 'Колонка 2', exact: true }).getByRole('button', { name: 'Добавить вложенный блок' }).click();
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[2]!.content as { columns: { blocks: unknown[] }[] }).columns[1]!.blocks.length).toBe(2);

  await page.getByRole('button', { name: '2. Вкладки', exact: true }).click();
  await tabs.getByRole('button', { name: '2. Работа', exact: true }).click();
  await page.getByRole('region', { name: 'Вкладки: Работа' }).getByRole('button', { name: 'Удалить вкладку или раздел', exact: true }).click();
  await expect.poll(() => (server.snapshot().chapters[0]!.blocks[1]!.content as { items: unknown[] }).items.length).toBe(1);
  await page.getByRole('button', { name: 'Действия с блоком «Вкладки»', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Создать копию', exact: true }).click();
  await expect.poll(() => server.snapshot().chapters[0]!.blocks.length).toBe(4);
  const ids = (block: { content: unknown }): string[] => JSON.stringify(block.content).match(/[0-9a-f]{8}-[0-9a-f-]{27}/g) ?? [];
  const [original, copy] = [server.snapshot().chapters[0]!.blocks[1]!, server.snapshot().chapters[0]!.blocks[2]!];
  expect(ids(copy)).toHaveLength(ids(original).length);
  expect(ids(copy).some((id) => ids(original).includes(id))).toBe(false);
});

test('composite blocks fit a 375px screen without page scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const server = longreadEditorServer(longreadCompositeFixture()); await server.attach(page);
  await expect(page.getByRole('textbox', { name: 'Ячейка: строка 2, столбец 1', exact: true })).toBeVisible();
  const { clientWidth, scrollWidth } = await page.evaluate(() => ({ clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
});

test('the formatting window of the sheets opens on selected longread text and its colour, size and capitals are saved', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'paragraph');
  const text = page.getByRole('textbox', { name: 'Текст', exact: true });
  await fillRich(page, text, 'Важно');
  await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.press('Shift+F10');
  const window = page.getByRole('dialog', { name: 'Форматирование текста' });
  await window.getByRole('button', { name: 'Цвет: #B91C1C', exact: true }).click();
  await window.getByRole('button', { name: 'Размер: Крупный', exact: true }).click();
  await window.getByRole('button', { name: 'Прописные', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect.poll(() => JSON.stringify(server.snapshot().chapters[1]!.blocks[0]?.content)).toContain('#B91C1C');
  expect(server.snapshot().chapters[1]!.blocks[0]!.content).toMatchObject({ runs: [{ text: 'Важно', color: '#B91C1C', size: 20, uppercase: true }] });
  await page.reload(); await expect(page.getByRole('navigation', { name: 'Главы', exact: true })).toBeVisible();
});

test('PR 439: a longread paragraph is aligned in the formatting window, saved on the block and kept after reload; table cells have no alignment row', async ({ page }) => {
  const server = longreadEditorServer(); await server.attach(page);
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await addLongreadBlock(page, 'paragraph');
  const text = page.getByRole('textbox', { name: 'Текст', exact: true });
  await fillRich(page, text, 'По центру');
  await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.press('Shift+F10');
  const window = page.getByRole('dialog', { name: 'Форматирование текста' });
  await expect(window.getByRole('group', { name: 'Выравнивание', exact: true }).getByRole('button')).toHaveCount(4);
  await window.getByRole('button', { name: /^По центру/ }).click();
  await page.keyboard.press('Escape');
  await expect(text.locator('p')).toHaveCSS('text-align', 'center');
  await expect.poll(() => JSON.stringify(server.snapshot().chapters[1]!.blocks[0]?.content)).toContain('"align":"center"');
  expect(server.snapshot().chapters[1]!.blocks[0]!.content).toMatchObject({ runs: [{ text: 'По центру' }], align: 'center' });
  await page.reload(); await expect(page.getByRole('navigation', { name: 'Главы', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: '2. Практика', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Текст', exact: true }).locator('p')).toHaveCSS('text-align', 'center');
  await page.getByRole('textbox', { name: 'Текст', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.press('ControlOrMeta+Shift+L');
  await expect.poll(() => JSON.stringify(server.snapshot().chapters[1]!.blocks[0]?.content)).not.toContain('align');
});

test('a longread without a course opens by its own address, shows where it is used and offers file and exercise blocks too', async ({ page }) => {
  const draft = { ...structuredClone(longreadFixture), lessonId: null, longreadId: longreadEntityId };
  const server = longreadEditorServer(draft); await server.attach(page, { entity: { placements: 0 } });
  await expect(page).toHaveURL(new RegExp(`/admin/longreads/${longreadEntityId}$`));
  await openMore(page, 'Где используется');
  const used = page.getByRole('dialog', { name: 'Где используется', exact: true });
  await expect(used.getByText('Лонгрид пока не подключён ни к одному курсу.')).toBeVisible();
  await expect(used.getByText('Правка видна во всех курсах, где подключён лонгрид.')).toBeVisible();
  await expect(used.getByText('Ещё курсов, к которым у вас нет доступа: 1')).toBeVisible();
  await expect(used.getByText(/доступны после подключения/)).toHaveCount(0);
  await used.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('button', { name: /^Вставить блок на позицию / }).last().click();
  const types = await longreadGallery(page).locator('[data-block-type]').evaluateAll((options) => options.map((option) => option.getAttribute('data-block-type')));
  await longreadGallery(page).press('Escape');
  expect(types).toContain('paragraph'); expect(types).toContain('embed');
  for (const kept of ['image', 'attachments', 'audio', 'video', 'exercise']) expect(types).toContain(kept);
  await addLongreadBlock(page, 'divider');
  await expect.poll(() => server.snapshot().chapters[0]!.blocks.at(-1)?.type).toBe('divider');
});

test('a longread used in a course lists the course and keeps the file blocks', async ({ page }) => {
  const draft = { ...structuredClone(longreadFixture), longreadId: longreadEntityId };
  const server = longreadEditorServer(draft); await server.attach(page, { entity: { placements: 1 } });
  await openMore(page, 'Где используется');
  const used = page.getByRole('dialog', { name: 'Где используется', exact: true });
  await expect(used.getByRole('link', { name: 'Безопасность' })).toHaveAttribute('href', `/admin/courses/${longreadCourseId}`);
  await used.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('button', { name: /^Вставить блок на позицию / }).last().click();
  await expect(longreadGallery(page).locator('[data-block-type="image"]')).toHaveCount(1);
  await expect(page.getByText(/доступны после подключения/)).toHaveCount(0);
  void server;
});

test('PR 551: a longread is taken out of a course from its "where it is used" panel, after a confirmation, without reloading the editor', async ({ page }) => {
  const draft = { ...structuredClone(longreadFixture), longreadId: longreadEntityId };
  const server = longreadEditorServer(draft); await server.attach(page, { entity: { placements: 1 } });
  const calls: string[] = [];
  await page.route(`**/api/v1/longreads/${longreadEntityId}/placements/*`, async (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    await route.fulfill({ json: { id: longreadEntityId, title: 'Безопасность', createdBy: null, draftRevision: 1, published: false, otherCourses: 0, placements: [] } });
  });
  await openMore(page, 'Где используется');
  const used = page.getByRole('dialog', { name: 'Где используется', exact: true });
  await expect(used.getByRole('link', { name: 'Безопасность' })).toBeVisible();
  await used.getByRole('button', { name: 'Отключить от курса' }).click();
  const confirm = page.getByRole('dialog').last();
  await expect(confirm).toContainText('Урок будет скрыт в курсе «Безопасность»');
  await confirm.getByRole('button', { name: 'Отключить от курса' }).click();
  await expect(used.getByText('Лонгрид пока не подключён ни к одному курсу.')).toBeVisible();
  expect(calls).toEqual([expect.stringMatching(/^DELETE .*\/placements\/38300000-0000-4000-8000-00000000000a$/)]);
  await expect(used.getByRole('button', { name: 'Подключить в курс' })).toBeVisible();
});

test('gallery inserts between blocks, supports slash, and keeps insertion in autosave and history', async ({ page }) => {
  const server = longreadEditorServer();
  await server.attach(page);
  const gallery = longreadGallery(page);
  const gap = page.getByRole('button', { name: 'Вставить блок на позицию 2', exact: true });
  await gap.click();
  const search = gallery.getByRole('searchbox', { name: 'Поиск по названию' });
  await expect(search).toBeFocused();
  await search.fill('Разделитель');
  await expect(gallery.locator('.lr-gallery-sample hr')).toBeVisible();
  await search.press('Enter');
  const order = () => server.snapshot().chapters[0]!.blocks.map((block) => block.type);
  await expect.poll(order).toEqual(['paragraph', 'divider', 'list', 'code']);
  await expect(page.getByRole('article', { name: '2. Разделитель' }).locator('hr')).toBeVisible();
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect.poll(order).toEqual(['paragraph', 'list', 'code']);
  await page.getByRole('button', { name: 'Повторить правку', exact: true }).click();
  await expect.poll(order).toEqual(['paragraph', 'divider', 'list', 'code']);

  await gap.press('/');
  await expect(gallery.getByRole('heading', { name: 'Недавние' })).toBeVisible();
  await search.fill('Заголовок');
  await search.press('Enter');
  const text = page.getByRole('textbox', { name: 'Текст', exact: true });
  await expect(text).toBeFocused();
  await text.press('/');
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(text).toHaveText('');
  await text.fill('Новый раздел');
  await page.getByRole('button', { name: '1. Текст', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Новый раздел', level: 2 })).toBeVisible();
  await expect.poll(order).toEqual(['paragraph', 'heading', 'divider', 'list', 'code']);
  await mockLongreadPreview(page, server.snapshot);
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  const preview = page.getByRole('dialog', { name: /Предпросмотр/ });
  const heading = preview.getByRole('heading', { name: 'Новый раздел', level: 3 });
  await expect(heading).toBeVisible();
  await expect(heading.locator('xpath=following-sibling::*[1]')).toHaveJSProperty('tagName', 'HR');
});

test.describe('touch reordering', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('reorders blocks by keyboard and chapters and blocks by touch', async ({ page, context }) => {
    const server = longreadEditorServer();
    await server.attach(page);
    const firstId = longreadFixture.chapters[0]!.id;
    const blockOrder = () => server.snapshot().chapters.find((chapter) => chapter.id === firstId)!.blocks.map((block) => block.type);
    await page.getByRole('button', { name: 'Перетащить блок «Список»' }).press('Alt+ArrowUp');
    await expect.poll(blockOrder).toEqual(['list', 'paragraph', 'code']);
    const session = await context.newCDPSession(page);
    async function drag(rows: string, from: number, to: number) {
      const target = page.locator(rows).nth(to);
      const handle = page.locator(rows).nth(from).locator('.lr-drag');
      await handle.scrollIntoViewIfNeeded();
      const start = (await handle.boundingBox())!, end = (await target.boundingBox())!;
      const x = Math.round(start.x + start.width / 2), y = Math.round(start.y + start.height / 2);
      const finish = Math.round(end.y + end.height / 2);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 12; step++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(y + (finish - y) * step / 12) }] });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }

    await drag('.lr-chapter-row', 1, 0);
    await expect.poll(() => server.snapshot().chapters[1]!.id).toBe(firstId);
    await page.getByRole('button', { name: '1. Список' }).click();
    await page.locator('#lr-block-settings').getByRole('button', { name: 'Закрыть', exact: true }).click();
    await drag('.lr-block', 1, 0);
    await expect.poll(blockOrder).toEqual(['paragraph', 'list', 'code']);
  });
});

test('reviews an AI translation in the mobile editor before saving it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  const server = longreadEditorServer();
  await server.attach(page, { beforeNavigate: async () => {
    await page.route('**/api/v1/ai/status', (route) => route.fulfill({ json: { available: true, features: ['translate'] } }));
    await page.route('**/api/v1/ai/draft', (route) => {
      expect(route.request().postDataJSON()).toEqual({ feature: 'translate', text: 'Введение', language: 'en' });
      return route.fulfill({ json: { draft: true, text: 'Introduction draft' } });
    });
  } });
  await openMore(page, 'Переводы');
  const dialog = page.getByRole('dialog', { name: 'Переводы' });
  await dialog.getByRole('button', { name: 'Добавить язык' }).click();
  await expect.poll(() => server.snapshot().settings.translations?.versions.en).toEqual({});
  await expect(dialog.getByLabel('Исходный текст')).toHaveValue('Введение');

  await dialog.getByRole('button', { name: 'Предложить перевод с ИИ' }).click();
  const translation = dialog.getByRole('textbox', { name: 'Перевод', exact: true });
  await expect(translation).toHaveValue('Introduction draft');
  expect(server.snapshot().settings.translations?.versions.en).toEqual({});
  await translation.fill('Introduction');
  await dialog.getByRole('button', { name: 'Применить перевод' }).click();
  await expect.poll(() => server.snapshot().settings.translations?.versions.en).toEqual({
    'intro/title': { source: 'Введение', text: 'Introduction' },
  });
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
});

test('collaboration card fits a phone and permits choosing an editor', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await longreadEditorServer().attach(page, { entity: { placements: 0 } });
  await openMore(page, 'Совместная работа');
  const dialog = page.getByRole('dialog', { name: 'Совместная работа' });
  await dialog.getByLabel('Редактор', { exact: true }).selectOption('editor');
  await expect(dialog.getByText('Журнал изменений')).toBeVisible();
  await dialog.getByRole('button', { name: 'Пригласить', exact: true }).click();
  await expect(dialog.getByText('Доступ к редактированию предоставлен.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('collaborators see active blocks and refresh saved changes', async ({ page, context }) => {
  const server = longreadEditorServer();
  const other = await context.newPage();
  await server.attach(page, { entity: { placements: 0 } });
  const first = page.getByRole('textbox', { name: 'Текст', exact: true });
  await first.fill('Правка первого автора');
  await expect.poll(() => server.snapshot().revision).toBe(2);
  await server.attach(other, { entity: { placements: 0 }, author: { id: 'other', firstName: 'Борис' } });
  await expect(other.getByText('Сейчас правит Анна')).toBeVisible();
  await expect(other.getByRole('textbox', { name: 'Текст', exact: true })).toHaveCount(0);
  await other.locator('.lr-block-label').last().click();
  await other.getByLabel('Текст кода', { exact: true }).fill('const other = true;');
  await expect.poll(() => server.snapshot().revision).toBe(3);
  await page.locator('.lr-block-label').last().click();
  await expect(page.getByText('Сейчас правит Борис')).toBeVisible();
  await expect(page.getByText('const other = true;', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Правка первого автора', { exact: true })).toBeVisible();
});
