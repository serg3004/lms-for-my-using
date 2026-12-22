// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchTheme: vi.fn(),
  saveTheme: vi.fn(),
  fetchBackgrounds: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));

const session = { currentUser: { id: 'u1', organizationId: 'org-1', roles: ['admin'], email: 'a@b.c', firstName: 'Анна', lastName: 'Админ' }, status: 'authenticated', refreshUser: vi.fn() };
vi.mock('../shared/session.js', () => ({ useSession: () => session, useOptionalSession: () => session }));
vi.mock('../features/admin-users/ActivationQrSheet.js', () => ({ ActivationQrSheet: () => <button type="button">Общий QR для активации</button> }));
vi.mock('../shared/theme.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/theme.js')>()), fetchOrganizationThemeSettings: mocks.fetchTheme, saveOrganizationThemeSettings: mocks.saveTheme }));
vi.mock('../shared/startPages.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../shared/startPages.js')>()),
  fetchAdminStartBackgrounds: mocks.fetchBackgrounds,
  uploadStartBackground: mocks.upload,
  removeStartBackground: mocks.remove,
}));

import { defaultThemeSettings } from '../shared/theme.js';
import { AdminThemeSettingsPage } from './AdminThemeSettingsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
const none = { all: null, login: null, activate: null, badge: null, dim: 45 };

beforeEach(async () => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia;
  await i18n.changeLanguage('ru');
  mocks.fetchTheme.mockReset().mockResolvedValue(defaultThemeSettings);
  mocks.saveTheme.mockReset().mockImplementation(async (_org: string, body: object) => ({ ...defaultThemeSettings, ...body }));
  mocks.fetchBackgrounds.mockReset().mockResolvedValue(none);
  mocks.upload.mockReset().mockResolvedValue({ ...none, all: 'https://files.test/bg.png' });
  mocks.remove.mockReset().mockResolvedValue(none);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter><AdminThemeSettingsPage /></MemoryRouter>));
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

const tab = (name: string) => [...(host?.querySelectorAll('[role="tab"]') ?? [])].find((item) => item.textContent === name) as HTMLButtonElement;
const open = (name: string) => act(async () => { tab(name).click(); });
const byLabel = (label: string) => host!.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const buttonText = (name: string) => [...host!.querySelectorAll('button')].find((item) => item.textContent?.trim() === name) as HTMLButtonElement;
const setInput = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('appearance page (stage 27.20)', () => {
  it('has three tabs and starts on the main one', () => {
    expect([...host!.querySelectorAll('[role="tab"]')].map((item) => item.textContent)).toEqual(['Основное', 'Стартовые страницы', 'Импорт и экспорт']);
    expect(tab('Основное').getAttribute('aria-selected')).toBe('true');
    expect(host!.textContent).toContain('Основной цвет');
    expect(host!.textContent).toContain('Предпросмотр');
  });

  it('keeps the shared activation QR among the page actions', () => {
    expect(host!.querySelector('.admin-header-actions')?.textContent).toContain('Общий QR для активации');
  });

  it('picks a colour swatch, shows the contrast hint and saves the look with the new fields', async () => {
    const save = host!.querySelector<HTMLButtonElement>('.pp-savebar .admin-btn--primary')!;
    expect(save.disabled).toBe(true);
    await act(async () => { byLabel(i18n.t('look.swatch.teal')).click(); });
    expect(host!.querySelector('[role="status"]')?.textContent).toMatch(/\d/);
    await act(async () => { buttonText(i18n.t('look.densityName.compact')).click(); });
    await act(async () => { (host!.querySelector<HTMLButtonElement>('.pp-savebar .admin-btn--primary'))!.click(); });
    expect(mocks.saveTheme).toHaveBeenCalledTimes(1);
    const body = mocks.saveTheme.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).toMatchObject({ colorPrimary: '#0f766e', density: 'compact' });
    expect(body).not.toHaveProperty('logoUrl');
    expect(host!.textContent).toContain(i18n.t('look.saved'));
  });

  it('refuses an empty name and a broken colour code', async () => {
    await act(async () => { setInput(host!.querySelector<HTMLInputElement>('#look-name')!, '  '); });
    await act(async () => { host!.querySelector<HTMLButtonElement>('.pp-savebar .admin-btn--primary')!.click(); });
    expect(host!.textContent).toContain(i18n.t('look.nameEmpty'));
    expect(mocks.saveTheme).not.toHaveBeenCalled();
    await act(async () => { setInput(host!.querySelector<HTMLInputElement>('#look-name')!, 'Школа'); setInput(host!.querySelector<HTMLInputElement>('#look-hex')!, '#12'); });
    await act(async () => { host!.querySelector<HTMLButtonElement>('.pp-savebar .admin-btn--primary')!.click(); });
    expect(host!.textContent).toContain(i18n.t('look.hexInvalid'));
    expect(mocks.saveTheme).not.toHaveBeenCalled();
  });

  it('restores the standard look in the draft', async () => {
    await act(async () => { byLabel(i18n.t('look.swatch.red')).click(); });
    await act(async () => { buttonText(i18n.t('look.standard')).click(); });
    expect(host!.textContent).toContain(i18n.t('look.standardApplied'));
  });

  it('imports a look from text and rejects nonsense', async () => {
    await open('Импорт и экспорт');
    const exported = host!.querySelector<HTMLTextAreaElement>('textarea[readonly]')!.value;
    expect(JSON.parse(exported)).toHaveProperty('colorPrimary');
    const area = host!.querySelector<HTMLTextAreaElement>('textarea:not([readonly])')!;
    await act(async () => { setInput(area, 'not json'); });
    await act(async () => { buttonText(i18n.t('look.apply')).click(); });
    expect(host!.textContent).toContain(i18n.t('look.importBad'));
    await act(async () => { setInput(area, JSON.stringify({ ...JSON.parse(exported), colorPrimary: '#be185d' })); });
    await act(async () => { buttonText(i18n.t('look.apply')).click(); });
    expect(host!.textContent).toContain(i18n.t('look.importOk'));
    await open('Основное');
    expect(host!.querySelector<HTMLInputElement>('#look-hex')!.value).toBe('#be185d');
  });

  it('uploads a start-page picture and removes it again', async () => {
    await open('Стартовые страницы');
    expect(host!.textContent).toContain('Для всех страниц');
    expect(host!.textContent).toContain('Вход по бейджу');
    const input = host!.querySelector<HTMLInputElement>('[data-testid="file-button-input"]')!;
    const file = new File(['x'], 'bg.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(mocks.upload).toHaveBeenCalledWith('org-1', 'all', file);
    const removeButton = [...host!.querySelectorAll('button')].find((item) => item.textContent === 'Убрать')!;
    await act(async () => { removeButton.click(); });
    expect(mocks.remove).toHaveBeenCalledWith('org-1', 'all');
  });

  it('shows no raw keys on any tab in any language', async () => {
    for (const language of ['kk', 'zh', 'en']) {
      await act(async () => { await i18n.changeLanguage(language); });
      for (const id of ['main', 'start', 'io']) {
        await open(i18n.t(`look.tabs.${id}`));
        expect(host!.textContent).not.toMatch(/\b(look|startPages|saveBar)\.[a-z]/);
      }
    }
  });
});
