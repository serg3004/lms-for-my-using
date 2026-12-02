import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { longreadEntityId } from '../fixtures/longread-editor.js';
import { longreadReaderServer } from '../fixtures/longread-reader.js';

async function checkLayout(page: Page, width: number, selector: string) {
  await page.setViewportSize({ width, height: 900 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const result = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations).toEqual([]);
}

test('chapter feedback is accessible and telemetry is limited to interaction counters', async ({ page }) => {
  const server = longreadReaderServer();
  const blockId = '38500000-0000-4000-8000-000000000501';
  server.draft.chapters[0]!.blocks.push({ id: blockId, type: 'flashcards', schemaVersion: 1, known: true, title: null, hidden: false,
    content: { perRow: 2, cards: [{ id: '38500000-0000-4000-8000-000000000502', front: 'Карточка', back: 'Текст карточки' }] } });
  const batches: Record<string, unknown>[] = [];
  let feedback: { id: string; rating: string; question: string; reply: string | null } | null = null;
  await page.setViewportSize({ width: 375, height: 900 });
  await server.attach(page, { standalone: true, feedbackEnabled: true, beforeNavigate: async () => {
    await page.route('**/interactions', async (route) => {
      batches.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({ status: 204 });
    });
    await page.route('**/chapter-feedback?*', (route) => route.fulfill({ body: JSON.stringify(feedback), contentType: 'application/json' }));
    await page.route('**/chapter-feedback', async (route) => {
      const { rating, question } = route.request().postDataJSON() as { rating: string; question: string };
      feedback = { id: 'feedback-1', rating, question, reply: null };
      await route.fulfill({ json: feedback });
    });
  } });
  await page.getByRole('button', { name: /Карточка/ }).click();
  await page.getByText('Отзыв о главе', { exact: true }).click();
  await page.getByRole('radio', { name: 'Непонятно' }).check();
  await page.getByRole('textbox', { name: /Вопрос автору/ }).fill('Можно привести пример?');
  await checkLayout(page, 375, '.longread-reader details');
  await page.getByRole('button', { name: 'Отправить отзыв' }).click();
  await expect(page.getByText('Отзыв сохранён.')).toBeVisible();
  await expect(page.getByText('Можно привести пример?')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect.poll(() => batches.flatMap((batch) => batch.events as unknown[])).toContainEqual({ blockId, event: 'flipped', count: 1 });
  expect(JSON.stringify(batches)).not.toContain('Можно привести пример?');
  expect(JSON.stringify(batches)).not.toContain('Текст карточки');
  expect(JSON.stringify(batches)).not.toContain('reader-385');
});

test('analytics and the reply form fit narrow and wide screens', async ({ page }) => {
  const summary = { readers: 1, completed: 0, inProgress: 1, notStarted: 0, completionPercent: 0, averageProgress: 50, medianSecondsToFinish: null };
  const block = { id: 'block-1', chapter: 'Начало работы', block: 'Карточки', number: 1, interactive: true, opened: 2, clicked: 0, flipped: 3, marker: 0, step: 0, animation: 0, left: 1 };
  let reply = '';
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fulfill({ json: { id: 'author', organizationId: 'org', email: 'author@example.invalid', firstName: 'Анна', lastName: 'Автор', roles: ['admin'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path.endsWith('/notifications/unread-count')) return route.fulfill({ json: { count: 1 } });
    if (path.endsWith('/analytics')) return route.fulfill({ json: {
      longread: { id: longreadEntityId, title: 'Безопасная работа' }, place: 'all', places: [{ key: 'standalone', kind: 'standalone', title: null, ...summary }],
      summary, grading: null, chapters: [{ anchor: 'intro', title: block.chapter, entered: 1, completed: 0, medianSeconds: null }], exercises: [],
      engagement: { time: [{ anchor: 'intro', title: block.chapter, seconds: 90 }], blocks: [block] }, readers: { total: 0, page: 1, perPage: 25, items: [] },
    } });
    if (path.endsWith('/analytics/feedback')) return route.fulfill({ json: { page: 1, perPage: 25, total: 1, items: [{
      id: 'feedback-1', chapter: 'intro', place: 'standalone', rating: 'unclear', question: 'Можно привести пример?', reply: null, user: { firstName: 'Алексей', lastName: 'Читатель' },
    }] } });
    if (path.endsWith('/reply')) {
      reply = (route.request().postDataJSON() as { reply: string }).reply;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/admin/longreads/${longreadEntityId}/analytics#feedback`);
  await expect(page.getByRole('heading', { name: 'Где задерживаются' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Что открывают' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Где бросают' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Ответ автора' })).toBeVisible();
  await checkLayout(page, 375, '.lr-analytics');
  await checkLayout(page, 1440, '.lr-analytics');
  await page.getByRole('textbox', { name: 'Ответ автора' }).fill('Посмотрите второе правило.');
  await page.getByRole('button', { name: 'Отправить ответ' }).click();
  await expect(page.getByText('Посмотрите второе правило.')).toBeVisible();
  expect(reply).toBe('Посмотрите второе правило.');
});
