import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { LongreadDraft, LongreadEditLock, SaveLongread } from '../../web/src/shared/api/longreads.js';

export const longreadLessonId = '38300000-0000-4000-8000-000000000001';
export const longreadCourseId = '38300000-0000-4000-8000-000000000002';
export const longreadEntityId = '38300000-0000-4000-8000-000000000009';
export const longreadFixture: LongreadDraft = {
  lessonId: longreadLessonId, revision: 1, schemaVersion: 1,
  settings: { readingOrder: 'free', requiredChapters: 0, tableOfContents: 'expanded', direction: 'ltr', allowCopy: true },
  chapters: [
    { id: '38300000-0000-4000-8000-000000000003', title: 'Введение', hidden: false, anchor: 'intro', blocks: [
      { id: '38300000-0000-4000-8000-000000000004', type: 'paragraph', schemaVersion: 1, known: true, title: null, hidden: false, content: { runs: [{ text: 'Безопасная работа', bold: true }, { text: ' начинается с подготовки. ' }, { text: 'Инструкция', italic: true, underline: true, href: 'https://example.invalid/guide' }] } },
      { id: '38300000-0000-4000-8000-000000000005', type: 'list', schemaVersion: 1, known: true, title: null, hidden: false, content: { ordered: false, items: [{ level: 1, runs: [{ text: 'Проверить оборудование' }] }, { level: 2, runs: [{ text: 'Осмотреть кабель' }] }, { level: 3, runs: [{ text: 'Убедиться в целостности' }] }] } },
      { id: '38300000-0000-4000-8000-000000000006', type: 'code', schemaVersion: 1, known: true, title: null, hidden: false, content: { language: 'javascript', code: 'const ready = true;\n// Код остаётся текстом' } },
    ] },
    { id: '38300000-0000-4000-8000-000000000007', title: 'Практика', hidden: false, anchor: 'practice', blocks: [] },
  ],
};

/** A synthetic draft server for browser/visual/axe tests. Real CAS/tenant checks live in DB tests. */
export function longreadEditorServer(initial: LongreadDraft = longreadFixture) {
  let stored = structuredClone(initial), failure = 0;
  const writes: SaveLongread[] = [];
  const locks = new Map<string, LongreadEditLock & { userId: string }>();
  let held: (() => void) | null = null, hold = false;
  async function attach(page: Page, options: { locale?: 'ru' | 'en' | 'kk' | 'zh'; role?: 'admin' | 'instructor'; denied?: number; entity?: { placements: number }; beforeNavigate?: () => Promise<void>; author?: { id: string; firstName: string } } = {}) {
    const role = options.role ?? 'admin';
    const author = options.author ?? { id: 'author', firstName: 'Анна' };
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      const method = route.request().method();
      if (path === '/auth/me') return route.fulfill({ json: { id: author.id, organizationId: 'org', email: 'author@example.invalid', firstName: author.firstName, lastName: 'Автор', roles: [role], locale: options.locale ?? 'ru', timezone: 'UTC', status: 'active' } });
      if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
      if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
      if (path.endsWith('/features')) return route.fulfill({ json: { longreadEnabled: true } });
      if (path === `/lessons/${longreadLessonId}`) return route.fulfill({ json: { id: longreadLessonId, courseId: longreadCourseId, title: 'Безопасная работа', type: 'longread', status: 'draft', order: 0 } });
      if (options.entity && path === `/longreads/${longreadEntityId}`) {
        return route.fulfill({ json: { id: longreadEntityId, title: 'Безопасная работа', createdBy: null, draftRevision: stored.revision, published: false, otherCourses: 1,
          placements: options.entity.placements ? [{ id: '38300000-0000-4000-8000-00000000000a', courseId: longreadCourseId, courseTitle: 'Безопасность', lessonId: longreadLessonId, order: 0, required: true, status: 'draft' }] : [] } });
      }
      if (options.entity && path === `/longreads/${longreadEntityId}/collaborators`) {
        if (method === 'GET') return route.fulfill({ json: {
          canInvite: true, candidates: [{ id: 'editor', name: 'Елена' }],
          history: [{ id: 'event', name: 'Анна', createdAt: '2026-12-02T12:00:00Z' }],
        } });
        return route.fulfill({ json: { invited: true } });
      }
      if (options.entity && path === `/longreads/${longreadEntityId}/editor-presence`) {
        const { sessionId, target } = route.request().postDataJSON();
        locks.delete(sessionId);
        const others = [...locks.values()].filter((lock) => lock.userId !== author.id && lock.expiresAt > Date.now());
        if (target && !others.some((lock) => lock.id === target.id && lock.kind === target.kind)) {
          locks.set(sessionId, { ...target, userId: author.id, name: author.firstName, expiresAt: Date.now() + 120_000 });
        }
        return route.fulfill({ json: { revision: stored.revision, locks: others } });
      }
      if (path === `/lessons/${longreadLessonId}/longread` || (options.entity && path === `/longreads/${longreadEntityId}/draft`)) {
        if (options.denied) return route.fulfill({ status: options.denied, json: { message: 'Not available' } });
        if (method === 'GET') return route.fulfill({ json: options.entity ? { ...stored, longreadId: longreadEntityId } : stored });
        if (method === 'PUT') {
          const body = route.request().postDataJSON() as SaveLongread;
          writes.push(body);
          if (hold) await new Promise<void>((resolve) => { held = resolve; });
          if (failure) { const status = failure; failure = 0; return route.fulfill({ status, json: { message: 'Fixture failure' } }); }
          if (body.revision !== stored.revision) return route.fulfill({ status: 409, json: { message: 'Changed by someone else', currentRevision: stored.revision } });
          stored = { ...stored, revision: stored.revision + 1, settings: body.settings, chapters: body.chapters.map((chapter) => ({ ...chapter, id: chapter.id ?? randomUUID(), anchor: stored.chapters.find((c) => c.id === chapter.id)?.anchor ?? `ch-${randomUUID()}`,
            blocks: chapter.blocks.map((block) => ({ ...block, id: block.id ?? randomUUID(), known: true })) })) };
          return route.fulfill({ json: options.entity ? { ...stored, longreadId: longreadEntityId } : stored });
        }
      }
      return route.fulfill({ status: 404, json: { message: 'Unknown synthetic editor route' } });
    });
    await options.beforeNavigate?.();
    await page.goto(options.entity ? `/${role}/longreads/${longreadEntityId}` : `/${role}/lessons/${longreadLessonId}/longread`);
    if (!options.denied) {
      await expect(page.getByRole('heading', { level: 1, name: 'Безопасная работа' })).toBeVisible();
      if (!options.author && ['paragraph', 'heading', 'quote', 'note', 'list'].includes(initial.chapters[0]?.blocks[0]?.type ?? '')) await expect(page.locator('.tiptap:not(.admin-textarea)')).toBeVisible();
      else await expect(page.locator('.lr-editor')).toBeVisible();
    }
  }
  return { attach, writes, bumpRevision: () => { stored.revision++; }, snapshot: () => structuredClone(stored), failNext: (status: number) => { failure = status; },
    pause: () => { hold = true; }, resume: () => { hold = false; held?.(); held = null; } };
}

const compositeId = (n: number) => `38400000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cell = (text: string, extra: object = {}) => ({ runs: text ? [{ text }] : [], colSpan: 1, rowSpan: 1, covered: false, ...extra });
const nested = (n: number, text: string) => ({ id: compositeId(n), type: 'paragraph', schemaVersion: 1, content: { runs: [{ text }] } });

/** PR 384: a draft with a merged table, tabs, an accordion and two columns, used by e2e and visual tests. */
export function longreadCompositeFixture(): LongreadDraft {
  const draft = structuredClone(longreadFixture);
  draft.chapters[0]!.blocks = [
    { id: compositeId(10), type: 'table', schemaVersion: 1, known: true, title: null, hidden: false, content: { columns: 3, headerRow: true, rows: [
      { cells: [cell('Шаг', { colSpan: 2 }), cell('', { covered: true }), cell('Срок')] },
      { cells: [cell('Проверить питание'), cell('Электрик'), cell('Пн')] },
      { cells: [cell('Закрыть доступ'), cell('Мастер'), cell('Вт')] },
    ] } },
    { id: compositeId(20), type: 'tabs', schemaVersion: 1, known: true, title: null, hidden: false, content: { items: [
      { id: compositeId(21), title: 'Подготовка', blocks: [nested(22, 'Соберите инструмент'), nested(23, 'Проверьте допуски')] },
      { id: compositeId(24), title: 'Работа', blocks: [nested(25, 'Выполните наряд')] },
    ] } },
    { id: compositeId(30), type: 'columns', schemaVersion: 1, known: true, title: null, hidden: false, content: { count: 2, columns: [
      { id: compositeId(31), blocks: [nested(32, 'Слева')] }, { id: compositeId(33), blocks: [nested(34, 'Справа')] },
    ] } },
  ];
  return draft;
}

export function longreadGallery(page: Page) {
  return page.getByRole('dialog', { name: 'Галерея блоков', exact: true });
}

export async function addLongreadBlock(page: Page, type: string) {
  await page.getByRole('button', { name: /^Вставить блок на позицию / }).last().click();
  await longreadGallery(page).locator(`[data-block-type="${type}"]`).first().click();
}
