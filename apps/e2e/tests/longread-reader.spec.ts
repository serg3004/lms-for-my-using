import { expect, test } from '@playwright/test';
import { longreadReaderServer, openLongreadPreview, readerDraft } from '../fixtures/longread-reader.js';
import { longreadEditorServer, longreadEntityId, longreadLessonId } from '../fixtures/longread-editor.js';

test('published reader builds H2/H3 contents, preserves hidden contents headings, collapses the panel and restores reading position', async ({ page, context }) => {
  const server = longreadReaderServer(); await server.attach(page);
  const contents = page.getByRole('navigation', { name: 'Оглавление', exact: true });
  await expect(contents.locator('ul ul').getByRole('link', { name: 'Проверка оборудования', exact: true })).toBeVisible();
  await expect(contents.getByRole('link', { name: 'Только в тексте', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Только в тексте', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Скрыть оглавление', exact: true }).click(); await expect(contents).not.toBeVisible();
  await page.getByRole('button', { name: 'Показать оглавление', exact: true }).click();
  await contents.getByRole('link', { name: 'Проверка оборудования', exact: true }).click();
  await expect.poll(() => server.cursor().headingIndex).toBe(1);
  await page.getByRole('button', { name: 'Следующая глава', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  await expect.poll(() => server.cursor().chapter).toBe('practice');
  await page.close(); const reopened = await context.newPage(); await server.attach(reopened);
  await expect(reopened.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  expect(server.reads.some((path) => path.endsWith('/longread'))).toBe(false);
  expect(server.writes.every((item) => item.path.endsWith('/longread/position'))).toBe(true);
});

test('contents off keeps chapter navigation; code stays inert and copy restrictions preserve keyboard access', async ({ page }) => {
  const server = longreadReaderServer({ tableOfContents: 'off', allowCopy: false });
  server.draft.chapters[0]!.blocks.find((block) => block.type === 'code')!.content.code = '<script>window.longreadAttack = true</script>';
  await server.attach(page);
  await expect(page.getByRole('navigation', { name: 'Оглавление', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /оглавление/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Копировать код', exact: true })).toHaveCount(0);
  const code = page.locator('.longread-reader pre'); await code.focus(); await expect(code).toBeFocused();
  await expect(code).toContainText('<script>');
  expect(await page.evaluate(() => 'longreadAttack' in window)).toBe(false);
  await expect(page.locator('.longread-reader script,.longread-reader iframe')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Главы', exact: true }).locator('[aria-current=step]')).toContainText('Текущая');
});

test('printing is opt-in and uses a chapter layout with static media placeholders', async ({ page, context }) => {
  await longreadReaderServer().attach(page);
  await expect(page.getByRole('button', { name: 'Печать главы / PDF' })).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.longread-reader')).toBeHidden();

  const printable = await context.newPage();
  await printable.setViewportSize({ width: 375, height: 900 });
  await printable.addInitScript(() => { window.print = () => document.body.setAttribute('data-printed', 'yes'); });
  const server = longreadReaderServer({ allowPrint: true, allowCopy: false });
  const images = { still: '55800000-0000-4000-8000-000000000001', animated: '55800000-0000-4000-8000-000000000002' };
  server.draft.chapters[0]!.blocks.push(
    { id: 'video', type: 'video', schemaVersion: 1, known: true, content: { source: 'url', url: 'https://media.example.com/clip.mp4', caption: 'Подпись видео' } },
    { id: 'lottie', type: 'lottie', schemaVersion: 1, known: false, content: {} },
    ...Object.entries(images).map(([alt, fileId]) => ({ id: fileId, type: 'image', schemaVersion: 1, known: true, content: { fileId, alt, caption: '', width: 100, align: 'center' } })),
  );
  await server.attach(printable, { beforeNavigate: async () => {
    await printable.route('https://media.example.com/clip.mp4', (route) => route.abort());
    await printable.route(/\/files\/55800000-0000-4000-8000-00000000000[12]\/download/, (route) => route.fulfill({ json: {
      url: '/pr558-image.png', expiresIn: 300, animated: route.request().url().includes(images.animated),
    } }));
    await printable.route('**/pr558-image.png', (route) => route.fulfill({ contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAzsAAAAASUVORK5CYII=', 'base64'),
    }));
  } });
  await expect(printable.locator('video')).toBeVisible();
  await expect(printable.getByRole('img', { name: 'animated' })).toBeAttached();
  await printable.getByRole('button', { name: 'Печать главы / PDF' }).click();
  await expect(printable.locator('body')).toHaveAttribute('data-printed', 'yes');
  expect(await printable.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await printable.emulateMedia({ media: 'print' });
  await expect(printable.getByRole('heading', { name: 'Подготовка', exact: true })).toBeVisible();
  await expect(printable.getByText('Подпись видео', { exact: true }).last()).toBeVisible();
  await expect(printable.locator('.lr-print-media svg')).toHaveCount(3);
  await expect(printable.locator('.lr-print-media').first()).toBeVisible();
  await expect(printable.locator('.lr-print-media').last()).toBeVisible();
  await expect(printable.locator('video')).toBeHidden();
  await expect(printable.getByRole('img', { name: 'animated' })).toBeHidden();
  await expect(printable.getByRole('img', { name: 'still' })).toBeVisible();
  await expect(printable.getByRole('navigation')).toHaveCount(0);
  await expect(printable.getByRole('button')).toHaveCount(0);
  await expect(printable.locator('.longread-reader')).not.toContainText('SECRET HIDDEN');
});

for (const standalone of [false, true]) test(`a copied chapter link opens the learner's ${standalone ? 'standalone' : 'course'} reader`, async ({ page, context }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => sessionStorage.setItem('chapterLink', text) },
  }));
  const editor = longreadEditorServer(readerDraft());
  await editor.attach(page, { entity: standalone ? { placements: 0 } : undefined });
  await page.getByRole('button', { name: '2. Практика', exact: true }).click();
  await page.getByRole('button', { name: 'Действия с главой' }).click();
  await page.getByRole('menuitem', { name: 'Скопировать ссылку на главу' }).click();
  await expect(page.getByText('Ссылка на главу скопирована.')).toBeVisible();
  const copied = new URL((await page.evaluate(() => sessionStorage.getItem('chapterLink')))!);
  expect(copied.pathname + copied.hash).toBe(`${standalone ? `/learn/longreads/${longreadEntityId}` : `/learn/lessons/${longreadLessonId}`}#chapter=practice`);

  const reader = await context.newPage();
  await longreadReaderServer().attach(reader, { standalone, hash: copied.hash });
  await expect(reader.locator('[data-chapter-title]')).toHaveText('Практика');
  await expect(reader.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
});

test('sequential navigation uses server permissions and rejects a direct jump to a locked or hidden chapter', async ({ page, context }) => {
  const server = longreadReaderServer({ readingOrder: 'sequential', requiredChapters: 2 }); await server.attach(page);
  const chapters = page.getByRole('navigation', { name: 'Главы', exact: true });
  await expect(chapters.getByRole('button', { name: 'Итоги Закрыта' })).toBeDisabled();
  await expect(page.getByText('Чтобы продолжить, откройте главу «Практика».')).toBeVisible();
  const locked = await context.newPage(); await server.attach(locked, { hash: '#chapter=finish' });
  await expect(locked.getByRole('alert')).toContainText('недоступны'); await expect(locked.getByText('Третья глава. Итоги занятия.', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Следующая глава', exact: true }).click(); await expect.poll(() => server.cursor().maxReached).toBe(1);
  await expect(chapters.getByRole('button', { name: 'Итоги Доступна' })).toBeEnabled();
  await page.getByRole('button', { name: 'Следующая глава', exact: true }).click(); await expect(page.getByText('Третья глава. Итоги занятия.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Предыдущая глава', exact: true }).click(); await expect.poll(() => server.cursor().chapter).toBe('practice');
  const hidden = await context.newPage(); await server.attach(hidden, { hash: '#chapter=hidden' });
  await expect(hidden.getByRole('alert')).toContainText('недоступны'); await expect(hidden.getByText(/SECRET HIDDEN/)).toHaveCount(0);
});

test('a stable chapter hash opens the chapter and browser back restores navigation', async ({ page }) => {
  const server = longreadReaderServer(); await server.attach(page, { hash: '#chapter=practice' });
  await expect(page.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  const finish = page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: 'Итоги Доступна' });
  await finish.focus(); await finish.press('Enter');
  await expect(page.locator('[data-chapter-title]')).toBeFocused();
  await expect.poll(() => server.cursor().chapter).toBe('finish');
  // The server cursor moves before the page pushes its history entry; going back too early leaves the reader.
  await expect.poll(() => new URL(page.url()).hash).toContain('chapter=finish');
  await page.goBack(); await expect(page.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  await expect.poll(() => server.cursor().chapter).toBe('practice');
});

test('RTL keeps mixed text, numbers, links and code readable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 }); const server = longreadReaderServer({ direction: 'rtl' }); await server.attach(page);
  await expect(page.locator('.longread-reader')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Инструкция 123', exact: true })).toHaveAttribute('href', 'https://example.invalid/guide/123');
  await expect(page.locator('.longread-reader pre')).toHaveAttribute('dir', 'ltr');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('navigation failures retain the current chapter and retry succeeds', async ({ page }) => {
  const server = longreadReaderServer(); await server.attach(page); server.failNext(500);
  await page.getByRole('button', { name: 'Следующая глава', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await expect(page.getByRole('heading', { name: 'Подготовка', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
});

for (const role of ['admin', 'instructor'] as const) test(`${role} previews chapter two and changes device width without learning writes`, async ({ page }) => {
  const { dialog, forbiddenWrites, previewReads } = await openLongreadPreview(page, { role, chapter: 1 });
  await expect(dialog.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  const initialReads = previewReads.length; expect(initialReads).toBeGreaterThan(0);
  await dialog.getByRole('button', { name: 'Телефон', exact: true }).click();
  expect((await dialog.locator('.longread-reader').boundingBox())!.width).toBeLessThanOrEqual(375);
  await dialog.getByRole('button', { name: 'Планшет', exact: true }).click();
  expect((await dialog.locator('.longread-reader').boundingBox())!.width).toBeLessThanOrEqual(768);
  await expect(dialog.locator('header').getByRole('group', { name: 'Устройство предпросмотра' })).toBeVisible();
  await dialog.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: /Введение/ }).click();
  await expect(dialog.getByRole('heading', { name: 'Только в тексте', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Следующая глава', exact: true }).click();
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible();
  expect(forbiddenWrites).toEqual([]); expect(previewReads).toHaveLength(initialReads);
  await expect(page.getByRole('button', { name: 'Предпросмотр', exact: true })).toBeFocused();
});

test('preview shows device frames and a preview-only theme, remembers both for the session and fits a 360 px window', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { dialog, forbiddenWrites } = await openLongreadPreview(page, { role: 'admin', chapter: 1 });
  const frame = dialog.getByRole('group', { name: /Рамка устройства/ });
  await expect(frame).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Телефон', exact: true }).click();
  await expect(frame).toHaveAttribute('aria-label', 'Рамка устройства: Телефон');
  expect((await frame.boundingBox())!.width).toBeLessThanOrEqual(375);
  await expect(dialog.getByRole('button', { name: 'Телефон', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const pageTheme = await page.evaluate(() => document.documentElement.dataset['theme']);
  const background = () => frame.locator('.lr-device-screen').evaluate((node) => getComputedStyle(node).backgroundColor);
  const light = await background();
  await dialog.getByRole('button', { name: 'Тёмная тема', exact: true }).click();
  await expect(frame).toHaveAttribute('data-preview-theme', 'dark');
  expect(await background()).not.toBe(light);
  expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe(pageTheme);
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  const reopened = page.getByRole('dialog', { name: /Предпросмотр/ });
  await expect(reopened.getByRole('button', { name: 'Телефон', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(reopened.getByRole('button', { name: 'Тёмная тема', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await reopened.getByRole('button', { name: 'Копировать адрес предпросмотра', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\?preview=[0-9a-f-]{36}$/);
  await page.setViewportSize({ width: 360, height: 800 });
  await reopened.getByRole('button', { name: 'Планшет', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(forbiddenWrites).toEqual([]);
});

test('the preview asks the server to check the conditions when the box is ticked and says so', async ({ page }) => {
  const { dialog } = await openLongreadPreview(page, { role: 'admin', chapter: 1 });
  const box = dialog.getByRole('checkbox', { name: 'Проверять условия', exact: true });
  await expect(box).not.toBeChecked();
  const asked = page.waitForRequest((request) => /\/preview\?/.test(request.url()) && request.url().includes('check=true'));
  await box.check();
  await asked;
  await expect(dialog.getByRole('note')).toContainText('Условия прохождения проверяются так же, как у читателя');
});

test('with the conditions checked the author finishes chapters one by one and closing the preview forgets it', async ({ page }) => {
  const { dialog, forbiddenWrites } = await openLongreadPreview(page, { role: 'admin', chapter: 0 });
  await dialog.getByRole('checkbox', { name: 'Проверять условия', exact: true }).check();
  const chapters = dialog.getByRole('navigation', { name: 'Главы', exact: true });
  await expect(chapters.getByRole('button', { name: /Практика/ })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Завершить главу', exact: true }).click();
  await expect(chapters.getByRole('button', { name: /Практика/ })).toBeEnabled();
  await chapters.getByRole('button', { name: /Практика/ }).click();
  await expect(dialog.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  const reopened = page.getByRole('dialog', { name: /Предпросмотр/ });
  await reopened.getByRole('checkbox', { name: 'Проверять условия', exact: true }).check();
  await expect(reopened.getByRole('navigation', { name: 'Главы', exact: true }).getByRole('button', { name: /Практика/ })).toBeDisabled();
  expect(forbiddenWrites).toEqual([]);
});

test('reader settings and heading contents visibility save through the editor', async ({ page }) => {
  const { dialog, editor } = await openLongreadPreview(page);
  await dialog.getByRole('button', { name: '← В редактор', exact: true }).click();
  await page.getByRole('tab', { name: 'Чтение', exact: true }).click();
  await page.getByLabel('Направление текста', { exact: true }).selectOption('rtl');
  await page.getByLabel('Оглавление', { exact: true }).selectOption('off');
  await page.getByLabel('Разрешить печать', { exact: true }).check();
  await page.getByLabel('Число обязательных глав', { exact: true }).fill('2');
  await expect.poll(() => editor.snapshot().settings.direction).toBe('rtl');
  await page.getByRole('button', { name: '1. Заголовок', exact: true }).click();
  await page.getByLabel('Скрыть заголовок из оглавления', { exact: true }).check();
  await expect.poll(() => editor.snapshot().chapters[0]!.blocks[0]!.content.excludeFromToc).toBe(true);
  expect(editor.snapshot().settings).toMatchObject({ direction: 'rtl', tableOfContents: 'off', requiredChapters: 2, allowPrint: true });
});

for (const locale of ['en', 'kk', 'zh'] as const) test(`reader controls are localized in ${locale}`, async ({ page }) => {
  await longreadReaderServer().attach(page, { locale });
  await expect(page.getByRole('button', { name: { en: 'Next chapter', kk: 'Келесі тарау', zh: '下一章' }[locale], exact: true })).toBeVisible();
});
for (const denied of [403, 404]) test(`unavailable reader handles ${denied} without requesting a draft`, async ({ page }) => {
  const server = longreadReaderServer(); await server.attach(page, { denied }); await expect(page.getByRole('alert')).toBeVisible();
  expect(server.reads.some((path) => path === `/lessons/${longreadLessonId}/longread`)).toBe(false);
});

const motionTheme = { motion: { enabled: true, effect: 'up', speed: 'normal', parallax: false, progressBar: true, stickyTitle: true } } as never;

test('animations are off for an old longread and a block below the fold appears when it is reached (PR 588)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 420 });
  await longreadReaderServer().attach(page);
  await expect(page.getByRole('heading', { name: 'Подготовка', exact: true })).toBeVisible();
  await expect(page.locator('[data-lr-effect]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Остановить анимации' })).toHaveCount(0);
  const animated = await page.context().newPage();
  await animated.setViewportSize({ width: 375, height: 420 });
  await longreadReaderServer({ theme: motionTheme }).attach(animated);
  const blocks = animated.locator('[data-lr-effect="up"]');
  await expect(blocks.first()).toBeVisible();
  await expect(animated.getByRole('button', { name: 'Остановить анимации' })).toBeVisible();
  await expect(animated.locator('.lr-motion-bar')).toHaveCount(1);
  await expect(animated.locator('[data-lr-state="hidden"]').first()).toBeAttached();
  const code = animated.locator('[data-lr-effect]:has(pre)');
  await expect(code).toHaveAttribute('data-lr-state', 'hidden');
  await code.scrollIntoViewIfNeeded();
  await expect(code).toHaveAttribute('data-lr-state', 'shown');
  expect(await animated.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('reduced motion and the pause button show everything at once without any hidden block (PR 588)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 420 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await longreadReaderServer({ theme: motionTheme }).attach(page);
  await expect(page.getByRole('heading', { name: 'Подготовка', exact: true })).toBeVisible();
  await expect(page.locator('[data-lr-state]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Остановить анимации' })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(page.locator('[data-lr-state="hidden"]').first()).toBeAttached();
  await page.getByRole('button', { name: 'Остановить анимации' }).click();
  await expect(page.locator('.longread-reader')).toHaveAttribute('data-lr-paused', '');
  await expect(page.locator('[data-lr-state]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Включить анимации' })).toHaveAttribute('aria-pressed', 'true');
});

for (const { width, reducedMotion, saveData } of [
  { width: 1440, reducedMotion: false, saveData: false },
  { width: 375, reducedMotion: true, saveData: false },
  { width: 375, reducedMotion: false, saveData: true },
]) {
  test(`full-width section on ${width}px (reduced motion: ${reducedMotion}, data saving: ${saveData})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
    if (saveData) await page.addInitScript(() => {
      const connection = Object.assign(new EventTarget(), { saveData: true });
      Object.defineProperty(navigator, 'connection', { value: connection });
    });
    const server = longreadReaderServer({ allowPrint: true, tableOfContents: 'off' });
    const chapter = server.draft.chapters[0]!;
    const text = chapter.blocks[3]!;
    const videoId = '58900000-0000-4000-8000-000000000001';
    const posterId = '58900000-0000-4000-8000-000000000002';
    chapter.blocks = [{ ...text, id: '58900000-0000-4000-8000-000000000003', type: 'section', content: {
      height: 'screen', width: 'narrow', fixed: true,
      background: { kind: 'video', fileId: videoId, poster: { fileId: posterId }, dim: 65 },
      blocks: [{ id: text.id, type: 'paragraph', schemaVersion: 1, content: text.content }],
    } }, text];

    const requests: string[] = [];
    await server.attach(page, { locale: 'en', beforeNavigate: async () => {
      await page.route('**/files/*/download?version=1', (route) => {
        const video = route.request().url().includes(videoId);
        requests.push(video ? 'video' : 'poster');
        return route.fulfill({ json: { url: video ? '/section-background.webm' : '/section-poster.png', expiresIn: 60 } });
      });
      await page.route('**/section-poster.png', (route) => route.fulfill({
        contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64'),
      }));
      await page.route('**/section-background.webm', (route) => route.fulfill({
        contentType: 'video/webm', path: new URL('../fixtures/assets/longread-video.webm', import.meta.url).pathname,
      }));
    } });

    const section = page.locator('.lr-section');
    await section.scrollIntoViewIfNeeded();
    const bounds = (await section.boundingBox())!;
    const content = (await section.locator('.lr-section-content').boundingBox())!;
    const chapterBounds = (await page.locator('.lr-chapter-body').boundingBox())!;
    expect(bounds.width).toBeCloseTo(chapterBounds.width, 0);
    expect(content.width).toBeLessThanOrEqual(bounds.width);
    if (width > 375) expect(content.width).toBeLessThan(bounds.width);
    expect(bounds.height).toBeGreaterThanOrEqual(800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const poster = section.locator('.lr-no-print img');
    const printPoster = section.locator('.lr-print-media img');
    await expect(poster).toBeVisible();
    await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    const video = section.locator('video');
    if (reducedMotion || saveData) {
      await expect(video).toHaveCount(0);
      expect(requests).toContain('poster');
      expect(requests).not.toContain('video');
    } else {
      await expect(video).toHaveAttribute('autoplay', '');
      await expect(video).toHaveAttribute('playsinline', '');
      await expect(video).toHaveJSProperty('muted', true);
      await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0);
      expect(requests).toContain('video');
    }

    await page.emulateMedia({ media: 'print' });
    await expect(printPoster).toBeVisible();
    await expect(poster).not.toBeVisible();
    await expect(video).not.toBeVisible();
    await expect(section.getByText('Инструкция 123')).toBeVisible();
    if (width > 375) expect((await page.pdf()).includes(Buffer.from('/Subtype /Image'))).toBe(true);
  });
}
