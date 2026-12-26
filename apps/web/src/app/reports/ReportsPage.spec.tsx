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
vi.mock('../../shared/session.js', () => ({
  useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: session.roles } }),
  useOptionalSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: session.roles } }),
}));
const files = vi.hoisted(() => ({ saveReportFile: vi.fn(async () => undefined) }));
vi.mock('./download.js', () => files);

import { ReportsContent } from '../AdminReportsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); session.roles = ['admin']; });

const counts = { assigned: 4, passed: 2, failed: 1, inProgress: 1, notStarted: 0, overdue: 1, percent: 50, avgScore: 80 };
const progress = {
  dimension: 'users', truncated: false, kpi: counts, total: 1, page: 1, pageSize: 20,
  columns: [{ key: 'name', label: 'Сотрудник', defaultOn: true }, { key: 'assigned', label: 'Назначено', defaultOn: true }, { key: 'percent', label: 'Обученность, %', defaultOn: true }],
  rows: [{ id: 'u1', name: 'Анна Ким', ...counts }],
  filterOptions: { departments: [{ id: 'd1', name: 'Продажи' }], groups: [], managers: [] },
  courseOptions: [{ id: 'c1', title: 'Охрана труда' }],
};
const template = { id: 'users', area: 'people', areaLabel: 'Люди', title: 'Список пользователей', description: 'Все пользователи.', columns: [{ key: 'name', label: 'Сотрудник', defaultOn: true }] };
const file = { filename: 'report.csv', sheetName: 'Список пользователей', rows: [['Сотрудник'], ['Анна Ким']], csv: 'a', rowCount: 1 };
const history = { id: 'h1', kind: 'users', name: 'Список пользователей', config: { period: '30' }, format: 'csv', rowCount: 1, trigger: 'manual', by: 'Анна Ким', at: '2026-12-18T10:00:00.000Z' };

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/reports/progress')) return progress;
    if (path.startsWith('/reports/library/templates')) return { templates: [template] };
    if (path.startsWith('/reports/library/export')) return file;
    if (path.startsWith('/reports/library/run')) return { columns: template.columns, rows: [{ name: 'Анна Ким' }], truncated: false };
    if (path.startsWith('/reports/library/saved') && init?.method === 'POST') return { id: 's3' };
    if (path.startsWith('/reports/library/saved')) return { items: [
      { id: 's1', name: 'Мой вид', kind: 'progress', config: { period: '30', dimension: 'departments' }, updatedAt: '2026-12-18T10:00:00.000Z' },
      { id: 's2', name: 'Все сотрудники', kind: 'users', config: { period: '30', format: 'xlsx' }, updatedAt: '2026-12-18T10:00:00.000Z' },
    ] };
    if (path.startsWith('/reports/library/schedules') && init?.method === 'POST') return { id: 'r1' };
    if (path.startsWith('/reports/library/schedules')) return { items: [] };
    if (path.startsWith('/reports/library/history')) return { items: [history] };
    if (path.startsWith('/departments')) return { items: [], total: 0 };
    if (path.startsWith('/workplaces/geo-map')) return { rules: { policy: 'optional', radiusMeters: 150, lowThreshold: 70, requirePhoto: false }, days: 30, truncated: false, points: [] };
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show(url = '/') {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={[url]}><ReportsContent /></MemoryRouter>));
  await flush();
}
const button = (name: string, within: Element = host!) => [...within.querySelectorAll('button')].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
const press = async (name: string, within?: Element) => { await act(async () => button(name, within)!.click()); await flush(); };
const dialog = () => host!.querySelector('dialog[open]') as HTMLElement;
const type = (input: HTMLInputElement | HTMLSelectElement, value: string) => act(async () => {
  const select = input instanceof HTMLSelectElement;
  Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }));
});
const calls = (start: string) => client.apiRequest.mock.calls.filter((call) => String(call[0]).startsWith(start));
const lastProgress = () => String(calls('/reports/progress').at(-1)?.[0]);

describe('reports (stage 28.6)', () => {
  it('shows the ring, the numbers and the table of the first slice', async () => {
    await show();
    expect(host?.textContent).toContain('Обученность');
    expect(host?.textContent).toContain('4 назначения');
    expect(host?.querySelector('table')?.textContent).toContain('Анна Ким');
    expect(lastProgress()).toContain('dimension=users');
  });

  it('asks the server again for another slice and keeps the period', async () => {
    await show();
    await press('Подразделения');
    expect(lastProgress()).toContain('dimension=departments');
    expect(lastProgress()).toContain('from=');
  });

  it('refuses a period whose start is after the end and does not ask the server', async () => {
    await show();
    await type(host!.querySelector('select')!, 'custom');
    const [from, to] = [...host!.querySelectorAll<HTMLInputElement>('input[type="date"]')];
    const before = calls('/reports/progress').length;
    await type(from!, '2026-12-10');
    await type(to!, '2026-12-01');
    await flush();
    expect(host?.textContent).toContain('Начало позже конца');
    expect(calls('/reports/progress').length).toBe(before);
  });

  it('makes a file of the analysis through the server and hands it to the browser', async () => {
    await show();
    await press('Экспорт');
    await press('Экспорт в CSV');
    expect(calls('/reports/library/export')).toHaveLength(1);
    expect(files.saveReportFile).toHaveBeenCalledWith(expect.objectContaining({ rowCount: 1 }), 'csv');
    expect(host?.textContent).toContain('Файл готов');
  });

  it('opens a saved view in its slice', async () => {
    await show();
    await press('Мой вид');
    expect(lastProgress()).toContain('dimension=departments');
  });

  it('sets up a ready report, shows how many rows it holds and then the made report', async () => {
    await show('/?tab=templates');
    await press('Сформировать');
    await flush();
    expect(dialog().textContent).toContain('1 строка');
    await press('Сформировать', dialog());
    expect(dialog().textContent).toContain('Анна Ким');
    await press('Выгрузить CSV', dialog());
    expect(files.saveReportFile).toHaveBeenCalledWith(expect.objectContaining({ rowCount: 1 }), 'csv');
  });

  it('saves a ready report with its settings', async () => {
    await show('/?tab=templates');
    await press('Сформировать');
    await press('Сохранить отчёт', dialog());
    const name = [...host!.querySelectorAll('dialog[open]')].at(-1) as HTMLElement;
    await press('Сохранить', name);
    const post = calls('/reports/library/saved').find((call) => (call[1] as { method?: string } | undefined)?.method === 'POST');
    expect(JSON.parse((post![1] as { body: string }).body)).toMatchObject({ kind: 'users', config: { period: '30', format: 'csv', columns: ['name'] } });
  });

  it('keeps saved views out of the saved reports and makes a saved one in its format', async () => {
    await show('/?tab=saved');
    expect(host?.querySelector('table')?.textContent).not.toContain('Мой вид');
    await press('Сформировать');
    expect(String(calls('/reports/library/export')[0]?.[0])).toContain('/reports/library/export');
    expect(dialog().textContent).toContain('Excel');
  });

  it('asks for a real address before it creates a timetable', async () => {
    await show('/?tab=schedules');
    expect(host?.textContent).toContain('Расписаний пока нет');
    await press('Новое расписание');
    await press('Создать', dialog());
    expect(dialog().textContent).toContain('Укажите правильную почту');
    await type(dialog().querySelector<HTMLInputElement>('input[type="email"]')!, 'anna@company.example');
    await press('Создать', dialog());
    const post = calls('/reports/library/schedules').find((call) => (call[1] as { method?: string } | undefined)?.method === 'POST');
    expect(JSON.parse((post![1] as { body: string }).body)).toMatchObject({ kind: 'users', frequency: 'weekly', recipientEmail: 'anna@company.example' });
  });

  it('makes the same report again from the history', async () => {
    await show('/?tab=history');
    await press('Повторить');
    expect(calls('/reports/library/export')).toHaveLength(1);
    expect(dialog().textContent).toContain('Анна Ким');
  });

  it('has the tab «На карте» with the check map inside the reports', async () => {
    await show('/?tab=map');
    expect(host?.textContent).toContain('Где проводились проверки');
    expect(calls('/workplaces/geo-map')).not.toHaveLength(0);
  });

  it('gives a manager the map and the analysis, and the way to the team report', async () => {
    session.roles = ['manager'];
    await show('/?tab=history');
    expect([...host!.querySelectorAll('[role="tab"], .lr-seg button')].map((item) => item.textContent)).not.toContain('История выгрузок');
    expect(button('Новое расписание')).toBeUndefined();
    expect(host?.querySelector('a[href="/manager/reports"]')).not.toBeNull();
    expect(calls('/reports/library')).toHaveLength(0);
  });
});
