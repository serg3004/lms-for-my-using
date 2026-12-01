import { expect, test } from '@playwright/test';
import { longreadReaderServer } from '../fixtures/longread-reader.js';
import { longreadLessonId } from '../fixtures/longread-editor.js';

type Mark = { blockId: string; bookmarked: boolean; color: string | null; note: string | null; updatedAt: string };

test('reader searches only the open text, keeps a bookmark and a private note and jumps to a found place (PR 593)', async ({ page }) => {
  const server = longreadReaderServer({ readingOrder: 'free' });
  const store = new Map<string, Mark>(), saved: { blockId: string; body: Record<string, unknown> }[] = [];
  await server.attach(page, { beforeNavigate: async () => {
    await page.route(`**/api/v1/lessons/${longreadLessonId}/longread/marks**`, async (route) => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (request.method() === 'GET') return route.fulfill({ json: [...store.values()] });
      const blockId = decodeURIComponent(path.split('/').at(-1)!);
      if (request.method() === 'PUT') {
        const body = request.postDataJSON() as Record<string, unknown>; saved.push({ blockId, body });
        const before = store.get(blockId) ?? { blockId, bookmarked: false, color: null, note: null, updatedAt: '' };
        const mark = { ...before, ...body, updatedAt: '2026-12-01T10:00:00.000Z' } as Mark;
        if (mark.bookmarked || mark.color || mark.note) store.set(blockId, mark); else store.delete(blockId);
        return route.fulfill({ json: { mark: store.get(blockId) ?? null } });
      }
      store.delete(blockId); return route.fulfill({ status: 204, body: '' });
    });
  } });

  // Text of a hidden block or chapter is never offered.
  const search = page.locator('.lr-search');
  await search.getByRole('searchbox').fill('SECRET');
  await expect(search.getByText('Ничего не найдено').first()).toBeVisible();

  // A phrase from another chapter is found and the jump opens that chapter.
  await search.getByRole('searchbox').fill('Внимательно');
  await search.getByRole('button', { name: /Внимательно/ }).click();
  await expect(page.getByRole('heading', { name: 'Практическая часть', exact: true })).toBeVisible();
  await expect(page.locator('.lr-found')).toContainText('Внимательно');

  // A bookmark and a note on a paragraph are saved for the reader and come back after a reload.
  const paragraph = page.locator('.lr-mark', { hasText: 'Вторая глава' });
  await paragraph.getByRole('button', { name: 'Закладка', exact: true }).click();
  await expect(paragraph.getByRole('button', { name: 'Убрать закладку' })).toHaveAttribute('aria-pressed', 'true');
  await paragraph.getByRole('button', { name: 'Заметка и выделение', exact: true }).click();
  await paragraph.getByLabel('Заметка к этому абзацу').fill('Спросить у инструктора');
  await paragraph.getByRole('button', { name: 'Жёлтый', exact: true }).click();
  await paragraph.getByRole('button', { name: 'Сохранить заметку' }).click();
  await expect(paragraph).toContainText('Спросить у инструктора');
  expect(saved.map((item) => item.body)).toEqual([{ bookmarked: true }, { color: 'yellow' }, { note: 'Спросить у инструктора' }]);
  await page.reload();
  await expect(page.locator('.lr-mark', { hasText: 'Вторая глава' })).toContainText('Спросить у инструктора');
});
