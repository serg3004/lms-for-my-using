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

import { AdminEscalationPage } from './AdminEscalationPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

let rules = [
  { id: 'r1', event: 'overdue', delay: 3, recipient: 'head', channel: 'app', enabled: true, createdAt: '2026-12-01T00:00:00.000Z' },
  { id: 'r2', event: 'viol', delay: 0, recipient: 'admin', channel: 'mail', enabled: false, createdAt: '2026-12-02T00:00:00.000Z' },
];
let log: unknown[] = [];

beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  rules = rules.slice(0, 2);
  rules[0] = { ...rules[0]!, enabled: true };
  log = [];
  client.apiRequest.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === '/escalation/rules' && init?.method === 'POST') {
      const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
      rules = [...rules, { id: 'r3', enabled: true, createdAt: '2026-12-03T00:00:00.000Z', ...body } as (typeof rules)[number]];
      return rules[rules.length - 1];
    }
    if (path === '/escalation/rules') return { items: rules };
    if (path.startsWith('/escalation/rules/') && init?.method === 'PATCH') {
      const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
      rules = rules.map((rule) => (rule.id === path.split('/').pop() ? { ...rule, ...body } : rule));
      return {};
    }
    if (path.startsWith('/escalation/rules/') && init?.method === 'DELETE') {
      rules = rules.filter((rule) => rule.id !== path.split('/').pop());
      return null;
    }
    if (path.startsWith('/escalation/log')) return { items: log };
    if (path === '/escalation/run') {
      log = [{ id: 'l1', event: 'overdue', channel: 'app', status: 'sent', reason: null, data: { name: 'Иванов Иван', title: 'Охрана труда', date: '2026-12-10' }, recipientName: 'Петров Пётр', createdAt: '2026-12-21T08:00:00.000Z' }];
      return { checked: 1, sent: 1, skipped: 0, failed: 0 };
    }
    return {};
  });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/admin/escalation']}><AdminEscalationPage /></MemoryRouter>));
  await flush();
}
const button = (name: string) => [...(host?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === name) as HTMLButtonElement | undefined;
const calls = (method: string) => client.apiRequest.mock.calls.filter((call) => (call[1] as { method?: string } | undefined)?.method === method);

describe('escalation rules (stage 27.17)', () => {
  it('shows the rules in words, with the delay in the right unit and an empty journal', async () => {
    await show();
    const text = host?.textContent ?? '';
    expect(text).toContain('Просрочено назначение');
    expect(text).toContain('3 дня');
    expect(text).toContain('Руководитель подразделения');
    expect(text).toContain('Критичное нарушение в проверке');
    expect(text).toContain('сразу');
    expect(text).toContain('Пока ничего не отправлялось');
    const switches = [...host!.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
    expect(switches.map((item) => item.checked)).toEqual([true, false]);
  });

  it('switches a rule at once and tells the server', async () => {
    await show();
    const second = host!.querySelectorAll<HTMLInputElement>('input[role="switch"]')[1]!;
    await act(async () => second.click());
    await flush();
    expect(calls('PATCH')).toHaveLength(1);
    expect(String(calls('PATCH')[0]![0])).toBe('/escalation/rules/r2');
    expect(JSON.parse((calls('PATCH')[0]![1] as { body: string }).body)).toEqual({ enabled: true });
  });

  it('creates a rule from the dialog and refuses a wrong number', async () => {
    await show();
    await act(async () => button('Новое правило')!.click());
    expect(host?.textContent).toContain('Новое правило эскалации');
    const number = host!.querySelector<HTMLInputElement>('input[type="number"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => { setValue.call(number, '-2'); number.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => button('Создать')!.click());
    expect(host?.textContent).toContain('Введите целое число от 0.');
    expect(calls('POST')).toHaveLength(0);
    await act(async () => { setValue.call(number, '5'); number.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => button('Создать')!.click());
    await flush();
    expect(calls('POST')).toHaveLength(1);
    expect(JSON.parse((calls('POST')[0]![1] as { body: string }).body)).toEqual({ event: 'overdue', delay: 5, recipient: 'head', channel: 'app' });
    expect(host?.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('deletes a rule only after the confirmation', async () => {
    await show();
    await act(async () => host!.querySelector<HTMLButtonElement>('button.lr-iconbtn')!.click());
    expect(host?.textContent).toContain('Удалить правило?');
    expect(calls('DELETE')).toHaveLength(0);
    await act(async () => button('Удалить')!.click());
    await flush();
    expect(calls('DELETE')).toHaveLength(1);
    expect(host?.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('checks now and shows what was sent in the journal', async () => {
    await show();
    await act(async () => button('Проверить сейчас')!.click());
    await flush();
    expect(host?.textContent).toContain('Проверено: 1. Отправлено: 1');
    expect(host?.textContent).toContain('Просрочено: Иванов Иван, курс «Охрана труда», срок был 2026-12-10');
    expect(host?.textContent).toContain('Петров Пётр');
    expect(host?.textContent).toContain('Отправлено');
  });
});
