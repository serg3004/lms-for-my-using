// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listUserFields: vi.fn(), createUserField: vi.fn(), updateUserField: vi.fn(), archiveUserField: vi.fn(), restoreUserField: vi.fn(),
  deleteUserField: vi.fn(), reorderUserFields: vi.fn(), applyUserFieldTemplate: vi.fn(),
}));
vi.mock('../shared/api/userFields.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/api/userFields.js')>()), ...api }));
vi.mock('../shared/session.js', () => ({ useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: ['admin'] } }), useOptionalSession: () => null }));

import { AdminUserFieldsPage } from './AdminUserFieldsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
const labels = (ru: string, en = ru) => ({ ru, en, kk: ru, zh: ru });
const definition = (key: string, ru: string, extra: Record<string, unknown> = {}) => ({
  id: key, key, labels: labels(ru), type: 'text', required: false, unique: false, searchable: false, options: null, visibleTo: ['manager', 'self'], editableBy: ['self'], sortOrder: 10, archived: false, valueCount: 3, ...extra,
});

afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
  api.listUserFields.mockReset().mockResolvedValue({ items: [definition('employee_number', 'Табельный номер', { unique: true, searchable: true, editableBy: [] }), definition('telegram', 'Telegram', { type: 'phone' })] });
  for (const name of ['createUserField', 'updateUserField', 'archiveUserField', 'restoreUserField', 'deleteUserField', 'reorderUserFields']) (api as Record<string, ReturnType<typeof vi.fn>>)[name]!.mockReset().mockResolvedValue({});
  api.applyUserFieldTemplate.mockReset().mockResolvedValue({ created: [] });
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const button = (name: string, scope: ParentNode | undefined = host) => [...(scope?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim().startsWith(name)) as HTMLButtonElement | undefined;
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter><AdminUserFieldsPage /></MemoryRouter>));
  await flush();
}
function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('user fields page (PR 500)', () => {
  it('lists the fields with type, rules, access and how many people have a value', async () => {
    await show();
    const text = host?.textContent ?? '';
    expect(text).toContain('Табельный номер');
    expect(text).toContain('уникальное, ищется');
    expect(text).toContain('руководитель: видит; сотрудник: видит');
    expect(text).toContain('сотрудник: правит');
    expect(host?.querySelector('code')?.textContent).toBe('employee_number');
  });

  const openWindow = () => [...document.querySelectorAll('dialog')].find((item) => item.hasAttribute('open')) as HTMLDialogElement;
  const labelled = (name: string) => [...(host?.querySelectorAll<HTMLElement>('[aria-label]') ?? [])].find((item) => item.getAttribute('aria-label') === name) as HTMLElement;
  const choose = (select: HTMLSelectElement, value: string) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };

  it('creates a field from the short window: the key follows the name, and the name fills every language', async () => {
    await show();
    await act(async () => button('Новое поле')?.click());
    const dialog = openWindow();
    await act(async () => type(dialog.querySelector('input') as HTMLInputElement, 'Размер обуви'));
    await act(async () => choose(dialog.querySelector('select') as HTMLSelectElement, 'list'));
    await act(async () => type(dialog.querySelectorAll('input')[1]!, '40, 41, 42'));
    await act(async () => button('Добавить', dialog)?.click());
    await flush();
    expect(api.createUserField).toHaveBeenCalledWith(expect.objectContaining({
      key: 'razmer_obuvi', type: 'list', labels: labels('Размер обуви'), inFilters: false, visibleTo: ['manager', 'self'], editableBy: [],
    }));
    expect(api.createUserField.mock.calls[0]![0].options.map((item: { labels: { ru: string } }) => item.labels.ru)).toEqual(['40', '41', '42']);
  });

  it('refuses a field without a name and a list without values', async () => {
    await show();
    await act(async () => button('Новое поле')?.click());
    const dialog = openWindow();
    await act(async () => button('Добавить', dialog)?.click());
    expect(dialog.textContent).toContain('Введите название поля');
    await act(async () => type(dialog.querySelector('input') as HTMLInputElement, 'Размер'));
    await act(async () => choose(dialog.querySelector('select') as HTMLSelectElement, 'list'));
    await act(async () => button('Добавить', dialog)?.click());
    expect(dialog.textContent).toContain('Перечислите варианты списка через запятую');
    expect(api.createUserField).not.toHaveBeenCalled();
  });

  it('switches «required» and «filter» in the table', async () => {
    await show();
    await act(async () => labelled('Обязательное: Telegram').click());
    await flush();
    expect(api.updateUserField).toHaveBeenCalledWith('telegram', { required: true });
    await act(async () => labelled('Фильтр в списках: Telegram').click());
    await flush();
    expect(api.updateUserField).toHaveBeenCalledWith('telegram', { inFilters: false });
  });

  it('opens all settings of a field by its name and saves them without the key and the type', async () => {
    await show();
    await act(async () => button('Telegram')?.click());
    await act(async () => button('Сохранить', openWindow())?.click());
    await flush();
    expect(api.updateUserField).toHaveBeenCalledWith('telegram', expect.objectContaining({ labels: labels('Telegram') }));
    expect(api.updateUserField.mock.calls[0]![1]).not.toHaveProperty('key');
    expect(api.updateUserField.mock.calls[0]![1]).not.toHaveProperty('type');
  });

  it('warns how many people hold a value before archiving, and deletes only an archived field', async () => {
    await show();
    await act(async () => labelled('Удалить поле «Табельный номер»').click());
    expect(openWindow().textContent).toContain('у людей: 3');
    await act(async () => button('Удалить', openWindow())?.click());
    await flush();
    expect(api.archiveUserField).toHaveBeenCalledWith('employee_number');
    // A field that is in use has no final delete.
    const extras = () => host?.querySelector('details') as HTMLElement;
    expect(button('Удалить', extras())).toBeUndefined();

    api.listUserFields.mockResolvedValue({ items: [definition('telegram', 'Telegram', { archived: true })] });
    await act(async () => (extras().querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await flush();
    expect(button('Вернуть', extras())).toBeDefined();
    await act(async () => button('Удалить', extras())?.click());
    expect(openWindow().textContent).toContain('будут удалены без возможности вернуть');
  });

  it('moves a field up and down, and restores the standard set', async () => {
    await show();
    const down = [...(host?.querySelectorAll('button') ?? [])].find((item) => item.getAttribute('aria-label')?.startsWith('Ниже')) as HTMLButtonElement;
    await act(async () => down.click());
    await flush();
    expect(api.reorderUserFields).toHaveBeenCalledWith(['telegram', 'employee_number']);
    await act(async () => button('Вернуть стандартный набор')?.click());
    await flush();
    expect(host?.textContent).toContain('Все поля стандартного набора уже есть.');
  });
});
