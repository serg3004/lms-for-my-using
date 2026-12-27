// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
// The course list binds its own copy of the request function, so it is replaced here the same way.
vi.mock('../shared/api/courses.js', () => ({ listCourses: async () => ({ items: [{ id: '22222222-2222-4222-8222-222222222222', title: 'Пожарная безопасность' }], page: 1, pageSize: 100, total: 1 }) }));
vi.mock('../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/apiClient.js')>()), apiRequest: client.apiRequest }));
vi.mock('../shared/session.js', () => ({
  useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', email: 'a@example.test', firstName: 'Админ', lastName: 'Тест', roles: ['admin'] }, status: 'authenticated', refreshUser: vi.fn() }),
  useOptionalSession: () => null,
}));

import { AdminWorkplacesPage } from './AdminWorkplacesPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const CHECKLIST = '11111111-1111-4111-8111-111111111111';
const COURSE = '22222222-2222-4222-8222-222222222222';
let places: Record<string, unknown>[] = [];

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  places = [{ id: 'w1', name: 'Касса №1', departmentId: null, departmentName: 'Магазин', kind: 'checklist', targetId: CHECKLIST, targetTitle: 'Открытие смены', token: 'AAAAAAAAAAAAAAAAAAAAAAAA', latitude: 43.2, longitude: 76.9 }];
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === '/workplaces' && init?.method === 'POST') {
      const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
      places = [...places, { id: 'w2', departmentName: null, targetTitle: 'Пожарная безопасность', token: 'BBBBBBBBBBBBBBBBBBBBBBBB', ...body }];
      return places[places.length - 1];
    }
    if (path === '/workplaces') return { items: places };
    if (path.startsWith('/workplaces/') && init?.method === 'DELETE') { places = places.filter((item) => item.id !== path.split('/').pop()); return null; }
    if (path === '/checklists') return [{ id: CHECKLIST, title: 'Открытие смены', status: 'published' }];
    if (path.startsWith('/courses')) return { items: [{ id: COURSE, title: 'Пожарная безопасность' }], page: 1, pageSize: 100, total: 1 };
    if (path.startsWith('/material-library')) return [];
    if (path.startsWith('/longreads')) return { items: [], total: 0, page: 1, perPage: 100, counts: { all: 0, published: 0, draft: 0 } };
    if (path.startsWith('/departments')) return { items: [{ id: 'd1', name: 'Магазин' }], page: 1, pageSize: 100, total: 1 };
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/admin/workplaces']}><AdminWorkplacesPage /></MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
const calls = (method: string) => client.apiRequest.mock.calls.filter((call) => (call[1] as { method?: string } | undefined)?.method === method);
function type(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

describe('workplace QR codes', () => {
  it('shows the code of each workplace with what it opens', async () => {
    await show();
    expect(host?.textContent).toContain('Касса №1');
    expect(host?.textContent).toContain('Магазин');
    expect(host?.textContent).toContain('Открытие смены');
    expect(host?.querySelector('img.wp-qr')?.getAttribute('src')).toContain('data:image/svg+xml');
  });

  it('creates a code with the chosen object and a point', async () => {
    await show();
    await act(async () => button('Новый QR')?.click());
    await flush();
    const dialog = host?.querySelector('dialog[open]') as HTMLElement;
    const fields = [...dialog.querySelectorAll('input[type="text"]')] as HTMLInputElement[];
    act(() => type(fields[0]!, 'Склад: приёмка'));
    const selects = [...dialog.querySelectorAll('select')] as HTMLSelectElement[];
    act(() => type(selects[1]!, 'course'));
    await flush();
    await act(async () => (dialog.querySelector('button.wp-pin') as HTMLButtonElement).click());
    const [lat, lng] = [...dialog.querySelectorAll('input[type="text"]')].slice(1) as HTMLInputElement[];
    act(() => type(lat!, '43,2'));
    act(() => type(lng!, '76.9'));
    await act(async () => (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click());
    await flush();
    expect(JSON.parse(calls('POST')[0]![1].body)).toEqual({ name: 'Склад: приёмка', departmentId: 'd1', kind: 'course', targetId: COURSE, latitude: 43.2, longitude: 76.9, mapOnly: false });
    expect(host?.textContent).toContain('Склад: приёмка');
  });

  it('asks for both numbers of a point or none, and for a name', async () => {
    await show();
    await act(async () => button('Новый QR')?.click());
    await flush();
    const dialog = host?.querySelector('dialog[open]') as HTMLElement;
    await act(async () => (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click());
    expect(dialog.textContent).toContain('Введите название рабочего места.');
    await act(async () => (dialog.querySelector('button.wp-pin') as HTMLButtonElement).click());
    const fields = [...dialog.querySelectorAll('input[type="text"]')] as HTMLInputElement[];
    act(() => type(fields[0]!, 'Касса'));
    act(() => type(fields[1]!, '43.2'));
    await act(async () => (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click());
    expect(dialog.textContent).toContain('Введите оба числа точки');
    expect(calls('POST')).toHaveLength(0);
  });

  it('shows the page the employee will see and the sheet for printing', async () => {
    await show();
    await act(async () => button('Проверить скан')?.click());
    expect(host?.querySelector('dialog[open]')?.textContent).toContain('Так увидит сотрудник');
    expect(host?.querySelector('dialog[open]')?.textContent).toContain('Начать проверку');
    await act(async () => button('Закрыть')?.click());
    await act(async () => button('Лист для печати')?.click());
    expect(host?.querySelector('dialog[open]')?.textContent).toContain('Касса №1');
    expect(host?.querySelector('dialog[open]')?.textContent).toContain('Чек-лист: Открытие смены');
  });

  it('deletes a code only after the confirmation', async () => {
    await show();
    await act(async () => (host?.querySelector('button[aria-label^="Удалить код"]') as HTMLButtonElement).click());
    expect(calls('DELETE')).toHaveLength(0);
    await act(async () => [...(host?.querySelectorAll('dialog[open] button') ?? [])].find((item) => item.textContent === 'Удалить')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await flush();
    expect(calls('DELETE')).toHaveLength(1);
    expect(host?.textContent).toContain('QR рабочих мест пока нет');
  });
});
