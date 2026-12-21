// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../shared/apiClient.js')>()), apiRequest: client.apiRequest }));
vi.mock('../../shared/session.js', () => ({ useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: ['admin'] } }), useOptionalSession: () => null }));
const files = vi.hoisted(() => ({ saveReportFile: vi.fn() }));
vi.mock('./download.js', () => files);

import { AnalyticsContent } from '../AdminAnalyticsPage.js';
import { ReportsContent } from '../AdminReportsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const counts = { assigned: 4, passed: 2, failed: 1, inProgress: 1, notStarted: 0, overdue: 1, percent: 50, avgScore: 80 };
const progress = {
  dimension: 'users', truncated: false, kpi: counts, total: 1, page: 1, pageSize: 25,
  columns: [{ key: 'name', label: 'Сотрудник', defaultOn: true }, { key: 'assigned', label: 'Назначено', defaultOn: true }, { key: 'percent', label: 'Обученность, %', defaultOn: true }],
  rows: [{ id: 'u1', name: 'Анна Ким', ...counts }],
  filterOptions: { departments: [{ id: 'd1', name: 'Продажи' }], groups: [], managers: [] },
  courseOptions: [{ id: 'c1', title: 'Охрана труда' }],
};
const overview = {
  truncated: false, kpi: { ...counts, activeUsers: 3, courses: 2, certificates: 1 },
  series: [{ date: '2026-12-01', value: 1 }, { date: '2026-12-02', value: 2 }],
  byDepartment: [{ id: 'd1', name: 'Продажи', ...counts }], overdueByCourse: [{ id: 'c1', name: 'Охрана труда', ...counts }],
  ranking: [{ id: 'u1', name: 'Анна Ким', ...counts }], courseTable: [{ id: 'c1', name: 'Охрана труда', ...counts }],
  options: { courses: [{ id: 'c1', title: 'Охрана труда' }], users: [{ id: 'u1', name: 'Анна Ким' }] },
};

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/reports/progress')) return progress;
    if (path.startsWith('/reports/analytics-overview')) return overview;
    if (path.startsWith('/reports/library/templates')) return { templates: [{ id: 'users', area: 'people', areaLabel: 'Люди', title: 'Список пользователей', description: 'Все пользователи.', columns: [] }] };
    if (path.startsWith('/reports/library/export')) return { filename: 'report.csv', sheetName: 'Отчёт', rows: [['a']], csv: 'a', rowCount: 1 };
    if (path.startsWith('/reports/library/saved') && init?.method === 'POST') return { id: 's1' };
    if (path.startsWith('/reports/library/saved')) return { items: [{ id: 's1', name: 'Мой вид', kind: 'progress', config: { period: '30', dimension: 'departments' }, updatedAt: '2026-12-18T10:00:00.000Z' }] };
    if (path.startsWith('/reports/library/schedules')) return { items: [] };
    if (path.startsWith('/reports/library/history')) return { items: [] };
    if (path.startsWith('/workplaces/geo-map')) return { rules: { policy: 'optional', radiusMeters: 150, lowThreshold: 70, requirePhoto: false }, days: 30, truncated: false, points: [] };
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show(node: React.ReactNode, url = '/') {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
const progressCalls = () => client.apiRequest.mock.calls.map((call) => String(call[0])).filter((path) => path.startsWith('/reports/progress'));

describe('reports and analytics (stage 27.12)', () => {
  it('shows the ring, the numbers and the table of the first slice', async () => {
    await show(<ReportsContent />);
    expect(host?.textContent).toContain('Обученность');
    expect(host?.textContent).toContain('2 из 4 назначенных');
    expect(host?.querySelector('table')?.textContent).toContain('Анна Ким');
    expect(progressCalls()[0]).toContain('dimension=users');
  });

  it('asks the server again for another slice and keeps the period', async () => {
    await show(<ReportsContent />);
    await act(async () => button('Подразделения')?.click());
    await flush();
    const last = progressCalls().at(-1) ?? '';
    expect(last).toContain('dimension=departments');
    expect(last).toContain('from=');
  });

  it('refuses a period whose start is after the end and does not ask the server', async () => {
    await show(<ReportsContent />);
    const select = host?.querySelector('select') as HTMLSelectElement;
    await act(async () => { select.value = 'custom'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    const [from, to] = [...(host?.querySelectorAll('input[type="date"]') ?? [])] as HTMLInputElement[];
    const set = (input: HTMLInputElement, value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const before = progressCalls().length;
    await set(from!, '2026-12-10');
    await set(to!, '2026-12-01');
    await flush();
    expect(host?.textContent).toContain('Начало позже конца');
    expect(progressCalls().length).toBe(before);
  });

  it('makes a file through the server and hands it to the browser', async () => {
    await show(<ReportsContent />);
    await act(async () => button('Выгрузить')?.click());
    const csv = [...(host?.querySelectorAll('[role="menuitem"]') ?? [])].find((item) => item.textContent === 'CSV') as HTMLElement;
    await act(async () => csv.click());
    await flush();
    expect(client.apiRequest.mock.calls.some((call) => String(call[0]).startsWith('/reports/library/export'))).toBe(true);
    expect(files.saveReportFile).toHaveBeenCalledWith(expect.objectContaining({ rowCount: 1 }), 'csv');
    expect(host?.textContent).toContain('Файл готов');
  });

  it('lists the templates of the library and the saved views, and opens a saved view in its slice', async () => {
    await show(<ReportsContent />, '/?tab=templates');
    expect(host?.textContent).toContain('Список пользователей');
    act(() => root?.unmount()); host?.remove();
    await show(<ReportsContent />, '/?tab=saved');
    expect(host?.textContent).toContain('Мой вид');
    await act(async () => (host?.querySelector('.rp-link') as HTMLButtonElement).click());
    await flush();
    expect(progressCalls().at(-1)).toContain('dimension=departments');
  });

  it('shows the empty states of the schedule and the history', async () => {
    await show(<ReportsContent />, '/?tab=schedules');
    expect(host?.textContent).toContain('Расписаний пока нет');
    act(() => root?.unmount()); host?.remove();
    await show(<ReportsContent />, '/?tab=history');
    expect(host?.textContent).toContain('Отчётов пока нет');
  });

  it('has the tab «На карте» with the check map inside the reports', async () => {
    await show(<ReportsContent />, '/?tab=map');
    expect(host?.textContent).toContain('На карте');
    expect(host?.textContent).toContain('Где проводились проверки');
    expect(client.apiRequest.mock.calls.some((call) => String(call[0]).startsWith('/workplaces/geo-map'))).toBe(true);
  });

  it('draws the analytics: tiles, chart, donut and the table of courses', async () => {
    await show(<AnalyticsContent />);
    expect(host?.textContent).toContain('Завершённые курсы');
    expect(host?.querySelectorAll('.rp-tiles .stat-card')).toHaveLength(8);
    expect(host?.querySelector('svg.rp-chart__svg')).not.toBeNull();
    expect(host?.querySelector('svg.rp-donut')).not.toBeNull();
    expect(host?.querySelector('table')?.textContent).toContain('Охрана труда');
  });
});
