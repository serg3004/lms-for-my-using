// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getPasswordPolicy: vi.fn(), savePasswordPolicy: vi.fn(), getLoginProtection: vi.fn(), saveLoginProtection: vi.fn(), getSecurityPolicy: vi.fn(), saveSecurityPolicy: vi.fn(),
}));
vi.mock('../shared/api/organizations.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/api/organizations.js')>()), getPasswordPolicy: api.getPasswordPolicy, savePasswordPolicy: api.savePasswordPolicy, getLoginProtection: api.getLoginProtection, saveLoginProtection: api.saveLoginProtection }));
vi.mock('../shared/api/security.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/api/security.js')>()), getSecurityPolicy: api.getSecurityPolicy, saveSecurityPolicy: api.saveSecurityPolicy }));
vi.mock('../shared/session.js', () => ({ useSession: () => ({ currentUser: { id: 'u1', organizationId: 'org-1', roles: ['admin'] }, status: 'authenticated' }), useOptionalSession: () => null }));

import { AdminPasswordPolicyPage } from './AdminPasswordPolicyPage.js';

Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => {
  await i18n.changeLanguage('ru');
  api.getPasswordPolicy.mockReset().mockResolvedValue({ minLength: 8, historyCount: 3, requireUpper: false, requireLower: false, requireDigit: true, requireSpecial: false, forbidCommon: true, forbidPersonal: true, maxAgeDays: 0 });
  api.getLoginProtection.mockReset().mockResolvedValue({ maxFailures: 5, windowMinutes: 15, lockMinutes: 15, logRetentionDays: 90 });
  api.getSecurityPolicy.mockReset().mockResolvedValue({ idleMinutes: 0, twoFactorRoles: [], allowedIpRanges: [], showUserSessions: true });
  api.savePasswordPolicy.mockReset().mockImplementation(async (_id: string, value: unknown) => value);
  api.saveLoginProtection.mockReset().mockImplementation(async (_id: string, value: unknown) => value);
  api.saveSecurityPolicy.mockReset().mockImplementation(async (_id: string, value: unknown) => value);
});

async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter><AdminPasswordPolicyPage /></MemoryRouter>));
}
const button = (text: string) => [...document.querySelectorAll('button')].find((item) => item.textContent === text) as HTMLButtonElement;

describe('password policy page (stage 27.19)', () => {
  it('shows the saved values and keeps "Save" off until something changes', async () => {
    await show();
    expect((document.querySelector('#pp-min') as HTMLInputElement).value).toBe('8');
    expect(button(i18n.t('passwordPolicy.save')).disabled).toBe(true);
  });

  it('applies the recommended values and saves all three parts of the policy', async () => {
    await show();
    act(() => { button(i18n.t('passwordPolicy.recommended')).click(); });
    expect((document.querySelector('#pp-min') as HTMLInputElement).value).toBe('12');
    expect(button(i18n.t('passwordPolicy.save')).disabled).toBe(false);
    await act(async () => { button(i18n.t('passwordPolicy.save')).click(); });
    expect(api.savePasswordPolicy).toHaveBeenCalledWith('org-1', expect.objectContaining({ minLength: 12, requireUpper: true, requireSpecial: true, maxAgeDays: 90, historyCount: 8 }));
    expect(api.saveLoginProtection).toHaveBeenCalledWith('org-1', expect.objectContaining({ maxFailures: 5, lockMinutes: 15, windowMinutes: 15 }));
    expect(api.saveSecurityPolicy).toHaveBeenCalledWith('org-1', expect.objectContaining({ idleMinutes: 30, twoFactorRoles: [] }));
    expect(document.body.textContent).toContain(i18n.t('passwordPolicy.saved'));
  });

  it('checks a sample password against the rules without sending it anywhere', async () => {
    await show();
    const sample = document.querySelector<HTMLInputElement>('input[type="password"]') as HTMLInputElement;
    expect(sample).not.toBeNull();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(sample, 'Tulip-2026-Blue');
    act(() => { sample.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(document.querySelectorAll('.pp-rule--ok').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.pp-rule--bad').length).toBe(0);
    expect(api.savePasswordPolicy).not.toHaveBeenCalled();
  });

  it('says so when the policy cannot be loaded', async () => {
    api.getPasswordPolicy.mockRejectedValue(new Error('down'));
    await show();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(i18n.t('passwordPolicy.loadError'));
  });
});
