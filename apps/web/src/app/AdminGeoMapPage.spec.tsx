// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/apiClient.js')>()), apiRequest: client.apiRequest }));
vi.mock('../shared/session.js', () => ({
  useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', email: 'a@example.test', firstName: 'Админ', lastName: 'Тест', roles: ['admin'] }, status: 'authenticated', refreshUser: vi.fn() }),
  useOptionalSession: () => null,
}));
const csv = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../shared/downloadCsv.js', () => ({ downloadCsvFile: csv.download }));

import { AdminGeoMapPage } from './AdminGeoMapPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const point = (id: string, over: Record<string, unknown>) => ({
  id, sessionId: `s-${id}`, at: '2026-12-20T08:00:00.000Z', capturePoint: 'start', checklistId: 'c1', checklistTitle: 'Открытие смены', observerName: 'Петров Пётр', subjectName: 'Иванов Иван',
  percentage: 90, latitude: 43.2, longitude: 76.9, accuracyMeters: 12, workplace: { id: 'w1', name: 'Склад A', latitude: 43.2, longitude: 76.9 }, distanceMeters: 40, state: 'ok', ...over,
});
let days: string[] = [];

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  days = [];
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path.startsWith('/workplaces/geo-map')) {
      days.push(path.split('=')[1]!);
      return {
        rules: { policy: 'optional', radiusMeters: 150, lowThreshold: 70, requirePhoto: false }, days: 30, truncated: false,
        points: [
          point('p1', {}),
          point('p2', { id: 'p2', percentage: 40, state: 'warn', distanceMeters: 60, latitude: 43.2003 }),
          point('p3', { id: 'p3', state: 'far', distanceMeters: 1200, latitude: 43.21, checklistId: 'c2', checklistTitle: 'Обход склада' }),
          point('p4', { id: 'p4', state: 'unknown', workplace: null, distanceMeters: null, latitude: 43.22 }),
        ],
      };
    }
    if (path === '/workplaces/geo-rules' && init?.method === 'PUT') return { policy: 'required', radiusMeters: 300, lowThreshold: 70, requirePhoto: true };
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/admin/geo-map']}><AdminGeoMapPage /></MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
function type(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}
const tile = (label: string) => [...(host?.querySelectorAll('.gm-kpi .es-card') ?? [])].find((item) => item.textContent?.includes(label))?.querySelector('b')?.textContent;

describe('check map', () => {
  it('counts the checks, those out of the zone, the workplaces and the average result', async () => {
    await show();
    expect(tile('Проверок на карте')).toBe('4');
    expect(tile('Вне зоны')).toBe('1');
    expect(tile('Рабочих мест')).toBe('1');
    expect(tile('Средний результат')).toBe('78%');
    expect(host?.querySelectorAll('.gm-dot')).toHaveLength(4);
    expect(host?.textContent).toContain('допустимое расстояние (150 м)');
  });

  it('filters by the state and by the checklist', async () => {
    await show();
    await act(async () => button('Вне зоны')?.click());
    expect(host?.querySelectorAll('.gm-dot')).toHaveLength(1);
    expect(tile('Проверок на карте')).toBe('1');
    await act(async () => button('Все')?.click());
    act(() => type(host?.querySelectorAll('select')[0] as HTMLSelectElement, 'c2'));
    expect(host?.querySelectorAll('.gm-dot')).toHaveLength(1);
  });

  it('shows where and when a check was made after a press on its dot, and asks the server again for another period', async () => {
    await show();
    await act(async () => (host?.querySelectorAll('.gm-dot')[2] as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host?.textContent).toContain('Склад A');
    expect(host?.textContent).toContain('1200 м');
    expect(host?.textContent).toContain('Вне зоны рабочего места');
    act(() => type(host?.querySelectorAll('select')[1] as HTMLSelectElement, '90'));
    await flush();
    expect(days).toEqual(['30', '90']);
  });

  it('saves the rules: the policy and the allowed distance', async () => {
    await show();
    await act(async () => button('Правила геопозиции')?.click());
    const dialog = host?.querySelector('dialog[open]') as HTMLElement;
    act(() => type(dialog.querySelector('select') as HTMLSelectElement, 'required'));
    act(() => type(dialog.querySelector('input[type="number"]') as HTMLInputElement, '3'));
    await act(async () => (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click());
    expect(dialog.textContent).toContain('от 10 до 5000');
    act(() => type(dialog.querySelector('input[type="number"]') as HTMLInputElement, '300'));
    await act(async () => (dialog.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await act(async () => (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click());
    await flush();
    const put = client.apiRequest.mock.calls.find((call) => (call[1] as { method?: string } | undefined)?.method === 'PUT');
    expect(JSON.parse(put![1].body)).toEqual({ policy: 'required', radiusMeters: 300, requirePhoto: true });
  });

  it('hands the shown checks to a CSV file', async () => {
    await show();
    await act(async () => button('Вне зоны')?.click());
    await act(async () => button('Таблица CSV')?.click());
    expect(csv.download).toHaveBeenCalledTimes(1);
    const text = csv.download.mock.calls[0]![1] as string;
    expect(text).toContain('Обход склада');
    expect(text).not.toContain('Открытие смены');
  });
});
