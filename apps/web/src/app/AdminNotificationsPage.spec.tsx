// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/apiClient.js')>()), apiRequest: client.apiRequest }));
vi.mock('../shared/api/notifications.js', () => ({
  listNotifications: () => client.apiRequest('/notifications'),
  markAllNotificationsAsRead: () => client.apiRequest('/notifications/read-all', { method: 'PATCH' }),
  markNotificationAsRead: (id: string) => client.apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
  getUnreadNotificationCount: () => client.apiRequest('/notifications/unread-count'),
}));
vi.mock('../shared/session.js', () => ({
  useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', email: 'a@example.test', firstName: 'Админ', lastName: 'Тест', roles: ['admin'] }, status: 'authenticated', refreshUser: vi.fn() }),
  useOptionalSession: () => null,
}));

import { AdminNotificationsPage } from './AdminNotificationsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const now = Date.now();
type Notice = { id: string; type: string; data: Record<string, unknown>; link: null; readAt: string | null; createdAt: string };
let notices: Notice[] = [
  { id: 'n1', type: 'escalation_overdue', data: { name: 'Иванов Иван', title: 'Охрана труда', date: '2026-12-10' }, link: null, readAt: null, createdAt: new Date(now - 2 * 3_600_000).toISOString() },
  { id: 'n2', type: 'report_ready', data: { reportName: 'Прогресс', rowCount: 4 }, link: null, readAt: new Date(now - 3_600_000).toISOString(), createdAt: new Date(now - 86_400_000).toISOString() },
];
let matrix: Record<string, number[]> = { mail: [1, 1, 1], tg: [0, 1, 0], wa: [0, 0, 0], sms: [0, 1, 0], app: [1, 1, 1] };

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  notices = notices.map((item, index) => (index === 0 ? { ...item, readAt: null } : item));
  matrix = { mail: [1, 1, 1], tg: [0, 1, 0], wa: [0, 0, 0], sms: [0, 1, 0], app: [1, 1, 1] };
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === '/notification-preferences' && init?.method === 'PUT') { matrix = (JSON.parse(init.body ?? '{}') as { matrix: typeof matrix }).matrix; return { matrix }; }
    if (path === '/notification-preferences') return { matrix };
    if (path === '/notifications') return notices;
    if (path === '/notifications/read-all') { notices = notices.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })); return { ok: true }; }
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/admin/notifications']}><AdminNotificationsPage /></MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim().startsWith(name)) as HTMLButtonElement | undefined;

describe('notifications and channels (stage 27.17)', () => {
  it('shows the notices in words and counts the unread ones in the tab', async () => {
    await show();
    const text = host?.textContent ?? '';
    expect(text).toContain('Просрочено обучение');
    expect(text).toContain('Иванов Иван');
    expect(text).toContain('Непрочитанные (1)');
    expect(button('Прочитать все')).toBeDefined();
  });

  it('keeps only unread notices in the second tab', async () => {
    await show();
    await act(async () => button('Непрочитанные')!.click());
    expect(host?.querySelectorAll('.nt-row')).toHaveLength(1);
    expect(host?.textContent).not.toContain('Отчёт готов');
  });

  it('marks everything read', async () => {
    await show();
    await act(async () => button('Прочитать все')!.click());
    await flush();
    expect(client.apiRequest.mock.calls.some((call) => call[0] === '/notifications/read-all')).toBe(true);
    expect(host?.textContent).toContain('Непрочитанные (0)');
    expect(host?.querySelectorAll('.nt-row--unread')).toHaveLength(0);
  });

  it('shows the channels as a table of switches and saves a change', async () => {
    await show();
    const switches = [...host!.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
    expect(switches).toHaveLength(15);
    expect(switches[0]!.getAttribute('aria-label')).toBe('Почта, Назначение курса');
    expect(switches.filter((item) => item.checked)).toHaveLength(8);
    await act(async () => switches[3]!.click());
    await flush();
    expect(matrix.tg).toEqual([1, 1, 0]);
  });
});
