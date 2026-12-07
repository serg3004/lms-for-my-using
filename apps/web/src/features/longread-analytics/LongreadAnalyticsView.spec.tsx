import '../../i18n/index.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const reactMocks = vi.hoisted(() => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock('react', async () => ({ ...(await vi.importActual<typeof import('react')>('react')), ...reactMocks }));
import { LongreadAnalyticsView } from './LongreadAnalyticsView';

afterEach(() => { reactMocks.useEffect.mockReset(); reactMocks.useState.mockReset(); });
const summary = { readers: 6, completed: 2, inProgress: 2, notStarted: 2, completionPercent: 33, averageProgress: 45, medianSecondsToFinish: 600 };
const data = {
  longread: { id: 'l1', title: 'Safety rules', version: 3 }, place: 'all',
  places: [{ key: 'standalone', kind: 'standalone', title: null, ...summary }, { key: 'c1', kind: 'course', title: 'Onboarding', ...summary }],
  summary,
  chapters: [{ anchor: 'a', title: 'Intro chapter', entered: 5, completed: 4, medianSeconds: 120 }],
  exercises: [{ assessmentId: 'q1', title: 'Quiz one', attempts: 7, people: 4, passed: 3, averagePercent: 80 }],
  readers: { total: 1, page: 1, perPage: 25, items: [{ userId: 'u1', name: 'Anna Reader', department: 'Sales', place: null, status: 'in_progress', percent: 40, chapter: 'a', startedAt: null, updatedAt: null, completedAt: null }] },
};
const render = () => renderToStaticMarkup(<MemoryRouter><LongreadAnalyticsView longreadId="l1" backHref="/admin/longreads/l1" /></MemoryRouter>);

describe('LongreadAnalyticsView (PR 553)', () => {
  it('shows the places, the numbers, chapters, exercises and who reads', () => {
    reactMocks.useState.mockImplementation((initial: unknown) => [(initial as { status?: string } | null)?.status === 'loading' ? { status: 'loaded', data } : initial, vi.fn()]);
    const html = render();
    for (const text of ['Safety rules', 'Onboarding (6)', 'Отдельно, без курса (6)', 'Intro chapter', 'Quiz one', 'Anna Reader', 'Sales', '33%', '10 мин', 'Выгрузить в Excel', 'версия 3', 'data-testid="longread-kpis"', 'data-testid="longread-chart-1"', 'data-testid="longread-chart-2"', 'Поиск сотрудника', 'Все статусы']) expect(html).toContain(text);
  });
  it('shows the reset button only to those who may reset and the pager as «page of pages»', () => {
    reactMocks.useState.mockImplementation((initial: unknown) => [(initial as { status?: string } | null)?.status === 'loading' ? { status: 'loaded', data: { ...data, readers: { ...data.readers, total: 60 } } } : initial, vi.fn()]);
    const html = render();
    expect(html).not.toContain('Заставить пройти заново');
    expect(html).toContain('Страница 1 из 3');
    expect(renderToStaticMarkup(<MemoryRouter><LongreadAnalyticsView longreadId="l1" backHref="/x" canReset /></MemoryRouter>)).toContain('Заставить пройти заново');
  });
  it('shows an error when the analytics cannot be loaded', () => {
    reactMocks.useState.mockImplementation((initial: unknown) => [(initial as { status?: string } | null)?.status === 'loading' ? { status: 'error', message: 'x' } : initial, vi.fn()]);
    expect(render()).toContain('Не удалось загрузить аналитику.');
  });
});
