// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ login: vi.fn(), fetchPublicStartPages: vi.fn() }));
vi.mock('../shared/api/auth.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/api/auth.js')>()), login: api.login }));
vi.mock('../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/apiClient.js')>()), apiRequest: api.fetchPublicStartPages }));

import { LoginPage, loginLinkFor } from './LoginPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); localStorage.clear(); });
beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('ru');
  api.login.mockReset().mockResolvedValue({ user: { roles: ['learner'] } });
  api.fetchPublicStartPages.mockReset().mockResolvedValue({ all: null, login: null, activate: null, badge: null, dim: 45 });
});

async function show(url = '/login') {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={[url]}><LoginPage /></MemoryRouter>));
}
const method = (name: string) => [...(host?.querySelectorAll('.login-methods button') ?? [])].find((item) => item.textContent === name) as HTMLButtonElement;
const input = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`) as HTMLInputElement;
function type(id: string, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(id), value);
  act(() => { input(id).dispatchEvent(new Event('input', { bubbles: true })); });
}

describe('sign-in page rework (PR 617)', () => {
  it('asks for the full name as in the ID document, not "as in your card"', async () => {
    await show();
    await act(async () => { method('Табельный номер').click(); });
    expect(host!.textContent).toContain('Ф.И.О.');
    expect(input('lastName').placeholder).toBe('Полностью, как в удостоверении личности');
    expect(host!.textContent).not.toContain('Как в вашей карточке');
  });

  it('has no footer under the hero text', async () => {
    await show();
    expect(host!.querySelector('.login-hero__footer')).toBeNull();
  });

  it('QR tab: shows the organization QR for the typed organization, no pairing code', async () => {
    await show();
    await act(async () => { method('QR').click(); });
    expect(host!.querySelector('.login-qr img')).toBeNull();
    expect(host!.textContent).toContain('Введите ID организации');
    type('organizationId', 'demo');
    const image = host!.querySelector<HTMLImageElement>('.login-qr img');
    expect(image?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(host!.querySelector<HTMLAnchorElement>('.login-qr a')?.getAttribute('href')).toBe(loginLinkFor(window.location.origin, 'demo'));
  });

  it('the link of the QR opens the number method with the organization filled in', async () => {
    await show('/login?org=demo&method=number');
    expect(input('organizationId').value).toBe('demo');
    expect(input('employeeNumber')).not.toBeNull();
    expect(input('email')).toBeNull();
  });

  it('remembers only the organization: number and full name are personal data and stay off a shared device', async () => {
    await show('/login?org=demo&method=number');
    type('employeeNumber', '10245');
    type('lastName', 'Каримова Айгуль');
    type('password', 'Own-Pass7!');
    await act(async () => { host!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 10)); });
    const stored = localStorage.getItem('lms-remembered-login') ?? '';
    expect(JSON.parse(stored)).toEqual({ organizationId: 'demo', email: '' });
    expect(stored).not.toContain('10245');
    expect(stored).not.toContain('Каримова');
    expect(stored).not.toContain('Own-Pass7!');
    act(() => root?.unmount()); host?.remove();
    await show('/login');
    expect(input('organizationId').value).toBe('demo');
    await act(async () => { method('Табельный номер').click(); });
    expect(input('employeeNumber').value).toBe('');
    expect(input('lastName').value).toBe('');
  });

  it('asks for the code of the second step when the server answers with a challenge (stage 27.19)', async () => {
    api.login.mockResolvedValue({ twoFactor: 'verify', challengeToken: 'challenge-1' });
    await show('/login?org=demo&method=number');
    type('employeeNumber', '10245');
    type('lastName', 'Каримова Айгуль');
    type('password', 'Own-Pass7!');
    await act(async () => { host!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 10)); });
    expect(input('twoFactorCode')).not.toBeNull();
    expect(host!.querySelector<HTMLFormElement>('form.login-form[hidden]')).not.toBeNull();
    expect(host!.textContent).toContain('Введите код');
  });

  it('puts the picture of the organization behind the page', async () => {
    api.fetchPublicStartPages.mockResolvedValue({ all: 'https://files.test/all.png', login: 'https://files.test/login.png', activate: null, badge: null, dim: 30 });
    vi.useFakeTimers();
    try {
      await show('/login?org=demo&method=number');
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    } finally { vi.useRealTimers(); }
    const main = host!.querySelector<HTMLElement>('main.login-page');
    expect(main?.getAttribute('style')).toContain('https://files.test/login.png');
    expect(main?.getAttribute('style')).toContain('0.3');
  });

  it('keeps the plain page when the pictures cannot be loaded', async () => {
    api.fetchPublicStartPages.mockRejectedValue(new Error('offline'));
    await show('/login?org=demo&method=number');
    expect(host!.querySelector<HTMLElement>('main.login-page')?.style.backgroundImage).toBe('');
  });
});
