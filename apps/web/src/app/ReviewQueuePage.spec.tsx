// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/apiClient.js')>()), apiRequest: client.apiRequest }));
const checklists = vi.hoisted(() => ({ searchChecklistReviewQueue: vi.fn() }));
vi.mock('../shared/api/checklists.js', () => checklists);
vi.mock('../shared/session.js', () => ({ useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: ['admin'] } }), useOptionalSession: () => null }));

import { ReviewQueueContent } from './ReviewQueuePage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const answer = { id: 'a1', employee: { firstName: 'Анна', lastName: 'Ким' }, assessment: 'Охрана труда', question: 'Опишите эвакуацию', response: 'Выхожу по плану', dueAt: '2026-12-10T10:00:00.000Z', maxScore: 5, canReview: true, canReturn: true };
const instance = { id: 'c1', userId: 'u1', submittedAt: '2026-12-09T10:00:00.000Z', completedAt: null, updatedAt: '2026-12-09T10:00:00.000Z', passed: null, percentage: null, checklist: { title: 'Открытие смены' }, results: [] };

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  client.apiRequest.mockImplementation(async (path: string) => {
    if (path.startsWith('/assessment-reviews?status=pending')) return { answers: [answer], next: null };
    if (path.startsWith('/assessment-reviews?status=reviewed')) return { answers: [{ ...answer, id: 'a2', state: 'reviewed', score: 4, comment: 'Хорошо', reviewedAt: '2026-12-11T10:00:00.000Z' }], next: null };
    if (path.startsWith('/work-submissions?')) return { items: [] };
    if (path.startsWith('/users')) return { items: [{ id: 'u1', firstName: 'Иван', lastName: 'Петров' }] };
    return {};
  });
  checklists.searchChecklistReviewQueue.mockImplementation(async (query: { status?: string }) => ({ items: query.status === 'submitted' ? [instance] : [] }));
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter><ReviewQueueContent /></MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;

describe('review of works (stage 27.11)', () => {
  it('shows test answers and checklists in one list, oldest first, and the counts in the tabs', async () => {
    await show();
    const cards = [...(host?.querySelectorAll('.rv-card') ?? [])].map((card) => card.textContent ?? '');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain('Иван Петров');
    expect(cards[0]).toContain('Открытие смены');
    expect(cards[1]).toContain('Выхожу по плану');
    expect(host?.textContent).toContain('Ждут проверки (2)');
    // Stage 28.5: as in the reference, only the waiting works are counted.
    expect(host?.textContent).toContain('Проверено');
  });

  it('saves the score of a test answer from the dialog and reloads the list', async () => {
    await show();
    await act(async () => button('Проверить')?.click());
    const dialog = host?.querySelector('dialog[open]');
    expect(dialog?.textContent).toContain('Выхожу по плану');
    const score = dialog?.querySelector('input[type="number"]') as HTMLInputElement;
    expect(score.max).toBe('5');
    score.value = '4';
    const comment = dialog?.querySelector('textarea') as HTMLTextAreaElement;
    comment.value = 'Хорошо';
    await act(async () => (dialog?.querySelector('form') as HTMLFormElement).requestSubmit());
    await flush();
    expect(client.apiRequest).toHaveBeenCalledWith('/assessment-reviews/a1', expect.objectContaining({ method: 'POST', body: JSON.stringify({ score: 4, comment: 'Хорошо' }) }));
    expect(host?.textContent).toContain('Оценка сохранена');
  });

  it('returns a test answer for rework only with a comment', async () => {
    await show();
    await act(async () => button('Проверить')?.click());
    const dialog = host?.querySelector('dialog[open]');
    const back = [...(dialog?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === 'Вернуть на доработку') as HTMLButtonElement;
    await act(async () => back.click());
    expect(dialog?.textContent).toContain('напишите в комментарии');
    expect(client.apiRequest).not.toHaveBeenCalledWith('/assessment-reviews/a1/return', expect.anything());
    (dialog?.querySelector('textarea') as HTMLTextAreaElement).value = 'Опишите шаги подробнее';
    await act(async () => back.click());
    await flush();
    expect(client.apiRequest).toHaveBeenCalledWith('/assessment-reviews/a1/return', expect.objectContaining({ method: 'POST', body: JSON.stringify({ comment: 'Опишите шаги подробнее' }) }));
    expect(host?.textContent).toContain('Ответ возвращён');
  });

  it('shows the checked works on their own tab with the score', async () => {
    await show();
    await act(async () => (host?.querySelector('[role="tab"][id="reviews-tab-reviewed"]') as HTMLButtonElement).click());
    expect(host?.textContent).toContain('Оценка: 4 из 5');
    expect(host?.textContent).toContain('Хорошо');
    expect(host?.querySelector('.rv-card button')).toBeNull();
  });

  it('tells when one source is closed for the role and still shows the other', async () => {
    checklists.searchChecklistReviewQueue.mockRejectedValue(new Error('403'));
    await show();
    expect(host?.querySelectorAll('.rv-card')).toHaveLength(1);
    expect(host?.textContent).toContain('Часть работ не показана');
  });

  it('filters by source', async () => {
    await show();
    const select = host?.querySelector('select') as HTMLSelectElement;
    await act(async () => { select.value = 'checklist'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(host?.querySelectorAll('.rv-card')).toHaveLength(1);
    expect(host?.textContent).toContain('Открытие смены');
  });

  it('shows a practical work with the course and the kind and accepts it with a score', async () => {
    const work = { id: 'w1', kind: 'photo', text: 'Выкладка сделана', fileName: 'shelf.jpg', status: 'new', score: null, comment: null, submittedAt: '2026-12-08T10:00:00.000Z', createdAt: '2026-12-08T10:00:00.000Z', reviewedAt: null, course: { title: 'Торговый зал' }, user: { firstName: 'Олег', lastName: 'Сон', email: 'o@x.test' } };
    const usual = client.apiRequest.getMockImplementation()!;
    client.apiRequest.mockImplementation(async (path: string, init?: unknown) => (path === '/work-submissions?status=pending' ? { items: [work] } : usual(path, init)));
    await show();
    const first = host?.querySelector('.rv-card');
    expect(first?.textContent).toContain('Сон Олег');
    expect(first?.textContent).toContain('Торговый зал · Фото');
    await act(async () => first?.querySelector('button')?.click());
    const dialog = host?.querySelector('dialog[open]');
    expect(dialog?.querySelector('a')?.getAttribute('href')).toBe('/api/v1/work-submissions/w1/file');
    expect((dialog?.querySelector('input[type="number"]') as HTMLInputElement).value).toBe('80');
    await act(async () => (dialog?.querySelector('form') as HTMLFormElement).requestSubmit());
    await flush();
    expect(client.apiRequest).toHaveBeenCalledWith('/work-submissions/w1/accept', expect.objectContaining({ method: 'POST', body: JSON.stringify({ score: 80, comment: '' }) }));
    expect(host?.textContent).toContain('Работа зачтена');
  });
});
