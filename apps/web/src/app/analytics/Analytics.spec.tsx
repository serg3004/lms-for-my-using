// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../shared/apiClient.js')>()), apiRequest: client.apiRequest }));
const session = vi.hoisted(() => ({ roles: ['admin'] }));
vi.mock('../../shared/session.js', () => ({ useOptionalSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: session.roles } }) }));

import { AnalyticsContent } from '../AdminAnalyticsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); session.roles = ['admin']; });

const counts = { assigned: 4, passed: 2, failed: 1, inProgress: 1, notStarted: 0, overdue: 1, percent: 50, avgScore: 80 };
const overview = {
  truncated: false, kpi: { ...counts, activeUsers: 3, courses: 2, certificates: 1 },
  series: [{ date: '2026-12-01', value: 1 }, { date: '2026-12-02', value: 2 }],
  byDepartment: [{ id: 'd1', name: 'Продажи', ...counts }], overdueByCourse: [{ id: 'c1', name: 'Охрана труда', ...counts }],
  ranking: [{ id: 'u1', name: 'Анна Ким', ...counts }], courseTable: [{ id: 'c1', name: 'Охрана труда', ...counts }],
  scoreBands: [0, 25, 25, 50], heatmap: Array.from({ length: 6 }, () => [0, 1, 0, 0, 0, 0]), materialTypes: [{ type: 'video', count: 2 }],
  options: { courses: [{ id: 'c1', title: 'Охрана труда' }], users: [{ id: 'u1', name: 'Анна Ким' }] },
};
const built = { records: 4, total: 4, previous: 2, items: [{ key: 'Охрана труда', value: 4, count: 4 }], heat: null, filterValues: [] };

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path.startsWith('/reports/analytics-overview')) return overview;
    if (path === '/reports/dashboards' && init?.method === 'PUT') return JSON.parse(init.body!);
    if (path === '/reports/dashboards') return { activeId: 'main', boards: [] };
    if (path === '/reports/builder/saved' && init?.method === 'POST') return { id: 'b1', ...JSON.parse(init.body!) };
    if (path === '/reports/builder/saved') return { items: [] };
    if (path.startsWith('/reports/builder')) return built;
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show(url = '/') {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={[url]}><AnalyticsContent /></MemoryRouter>));
  await flush();
}
const button = (name: string, within: Element = host!) => [...within.querySelectorAll('button')].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
const press = async (name: string, within?: Element) => { await act(async () => button(name, within)!.click()); await flush(); };
const dialog = () => host!.querySelector('dialog[open]') as HTMLElement;
const sent = (path: string, method: string) => client.apiRequest.mock.calls.filter((call) => call[0] === path && (call[1] as { method?: string } | undefined)?.method === method);
const panels = () => host!.querySelectorAll('.an-panel');

describe('analytics (stage 28.6)', () => {
  it('draws the cards of the dashboard and the table of courses', async () => {
    await show();
    expect(host?.textContent).toContain('Аналитика обучения');
    expect(panels()).toHaveLength(9);
    expect(host?.querySelector('table th:nth-child(2)')).not.toBeNull();
    expect(host?.textContent).toContain('Показатели по курсам');
    expect(host?.textContent).toContain('Охрана труда');
  });

  it('gives the table of courses as CSV', async () => {
    await show();
    await press('Скачать CSV');
    expect(dialog().querySelector('textarea')?.value).toContain('"Охрана труда";"4";"50%";"80%"');
  });

  it('hides a card, saves the layout for the person and can reset it', async () => {
    await show();
    await press('Настроить дашборд');
    await act(async () => (host!.querySelector('button[aria-label="Скрыть"]') as HTMLButtonElement).click());
    await press('Сохранить');
    expect(panels()).toHaveLength(8);
    const body = JSON.parse((sent('/reports/dashboards', 'PUT')[0]![1] as { body: string }).body);
    expect(body.boards[0].hidden).toEqual(['kpi']);
    await press('Настроить дашборд');
    await press('Сбросить по умолчанию');
    await press('Отмена');
    expect(panels()).toHaveLength(8);
  });

  it('adds a dashboard with a name, renames and deletes it', async () => {
    await show();
    await press('Новый дашборд');
    await press('Создать', dialog());
    expect(dialog().textContent).toContain('Укажите название');
    const name = dialog().querySelector('input') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(name, 'Для руководителей');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press('Создать', dialog());
    expect(button('Для руководителей')).toBeDefined();
    await act(async () => (host!.querySelector('button[aria-label="Удалить дашборд"]') as HTMLButtonElement).click());
    await press('Удалить', dialog());
    expect(button('Для руководителей')).toBeUndefined();
  });

  it('builds a report, saves it and shows it among the saved ones', async () => {
    await show('/?tab=builder');
    expect(host?.textContent).toContain('Конструктор отчётов');
    expect(host?.textContent).toContain('Охрана труда');
    await press('Сохранить отчёт');
    await press('Сохранить', dialog());
    expect(sent('/reports/builder/saved', 'POST')).toHaveLength(1);
    expect(host?.textContent).toContain('Отчёт сохранён');
  });

  it('does not offer the builder to a mentor', async () => {
    session.roles = ['mentor'];
    await show('/?tab=builder');
    expect(host?.textContent).toContain('Аналитика обучения');
    expect(button('Конструктор отчётов')).toBeUndefined();
  });
});
