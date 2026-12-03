// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchTheme: vi.fn(),
  fetchBackgrounds: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));

const session = { currentUser: { id: 'u1', organizationId: 'org-1', roles: ['admin'], email: 'a@b.c', firstName: 'Анна', lastName: 'Админ' }, status: 'authenticated', refreshUser: vi.fn() };
vi.mock('../shared/session.js', () => ({ useSession: () => session, useOptionalSession: () => session }));
vi.mock('../features/admin-users/ActivationQrSheet.js', () => ({ ActivationQrSheet: () => <button type="button">Общий QR для активации</button> }));
vi.mock('../shared/theme.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/theme.js')>()), fetchOrganizationThemeSettings: mocks.fetchTheme }));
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
  mocks.fetchBackgrounds.mockReset().mockResolvedValue(none);
  mocks.upload.mockReset().mockResolvedValue({ ...none, all: 'https://files.test/bg.png' });
  mocks.remove.mockReset().mockResolvedValue(none);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter><AdminThemeSettingsPage /></MemoryRouter>));
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

const tab = (name: string) => [...(host?.querySelectorAll('[role="tab"]') ?? [])].find((item) => item.textContent === name) as HTMLButtonElement;
const open = (name: string) => act(async () => { tab(name).click(); });

describe('appearance tabs (PR 617)', () => {
  it('has five tabs and starts on the general one', () => {
    expect([...host!.querySelectorAll('[role="tab"]')].map((item) => item.textContent)).toEqual(['Основное', 'Цвета', 'Готовые схемы', 'Стартовые страницы', 'Импорт и экспорт']);
    expect(tab('Основное').getAttribute('aria-selected')).toBe('true');
    expect(host!.textContent).toContain('Отступы страницы');
    expect(host!.textContent).not.toContain('Основной цвет');
  });

  it('shows the colors on their own tab and the presets with translated names', async () => {
    await open('Цвета');
    expect(host!.textContent).toContain('Основной цвет');
    await open('Готовые схемы');
    const options = [...host!.querySelectorAll('option')].map((item) => item.textContent);
    expect(options).toEqual(['Синяя по умолчанию', 'Изумруд', 'Графит', 'Своя схема']);
  });

  it('keeps the shared activation QR among the page actions, not above the heading', () => {
    const actions = host!.querySelector('.admin-header-actions');
    expect(actions?.textContent).toContain('Общий QR для активации');
  });

  it('replaces the native file input of the logo by a translated button', () => {
    expect(host!.textContent).toContain('Выбрать файл');
    expect(host!.textContent).toContain('Файл не выбран');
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

  it('shows no English default texts on the start-pages tab in any language', async () => {
    for (const language of ['kk', 'zh', 'en']) {
      await act(async () => { await i18n.changeLanguage(language); });
      await open(i18n.t('startPages.appearance.tabs.start'));
      expect(host!.textContent).not.toContain('startPages.');
    }
  });
});
