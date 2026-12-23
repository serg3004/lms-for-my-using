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
  useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org-a', email: 'a@example.test', firstName: 'Админ', lastName: 'Тест', roles: ['admin'] }, status: 'authenticated', refreshUser: vi.fn() }),
  useOptionalSession: () => null,
}));

import { AdminSpacesPage } from './AdminSpacesPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const space = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, slug: id, color: '#4f46e5', archived: false, current: false, users: 3, courses: 2, assignments: 5, admins: [{ id: `${id}-admin`, name: 'Анна Админ', email: 'anna@example.test', owner: false, invited: false }], ...extra });
let list: Record<string, unknown>;

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  list = { accountName: 'Группа', isOwner: true, owner: { name: 'Олег Владелец', email: 'oleg@example.test' }, currentOrganizationId: 'org-a', canCreate: true, spaces: [space('org-a', 'Головной офис', { current: true }), space('org-b', 'Склад')] };
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === '/account/spaces' && !init?.method) return list;
    if (path === '/account/spaces' && init?.method === 'POST') return { id: 'org-c' };
    if (path === '/auth/switch-organization') return { accessToken: 'token' };
    return { id: 'ok' };
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/admin/spaces']}><AdminSpacesPage /></MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
const calls = (method: string) => client.apiRequest.mock.calls.filter((call) => (call[1] as { method?: string } | undefined)?.method === method);

describe('spaces page', () => {
  it('shows the owner, every space with its numbers and administrators, and the actions of the owner', async () => {
    await show();
    expect(host?.textContent).toContain('владелец аккаунта');
    expect(host?.textContent).toContain('Головной офис');
    expect(host?.textContent).toContain('Склад');
    expect(host?.textContent).toContain('Анна Админ');
    expect(button('Новое пространство')).toBeDefined();
    expect(button('Открыть')).toBeDefined();
    expect(button('В архив')).toBeDefined();
  });

  it('gives an administrator who is not the owner a list without actions', async () => {
    list = { ...list, isOwner: false, canCreate: false, spaces: [space('org-a', 'Головной офис', { current: true })] };
    await show();
    expect(host?.textContent).toContain('Вы видите только своё пространство');
    expect(button('Новое пространство')).toBeUndefined();
    expect(button('Войти')).toBeUndefined();
  });

  it('creates a space with the chosen name', async () => {
    await show();
    await act(async () => button('Новое пространство')?.click());
    const input = document.querySelector('dialog input[type="text"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Филиал');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Создать')?.click());
    await flush();
    const post = calls('POST').find((call) => call[0] === '/account/spaces');
    expect(JSON.parse((post?.[1] as { body: string }).body)).toMatchObject({ name: 'Филиал' });
  });

  it('asks before archiving and archives only after the confirmation', async () => {
    await show();
    await act(async () => button('В архив')?.click());
    expect(calls('POST').some((call) => String(call[0]).endsWith('/archive'))).toBe(false);
    const confirm = [...document.querySelectorAll('dialog button')].find((item) => item.textContent?.trim() === 'В архив') as HTMLButtonElement;
    await act(async () => confirm.click());
    await flush();
    expect(calls('POST').some((call) => call[0] === '/account/spaces/org-b/archive')).toBe(true);
  });
});
