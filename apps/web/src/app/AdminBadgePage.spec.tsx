// @vitest-environment jsdom
import '../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/adminPage.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/adminPage.js')>();
  return { ...actual, AdminPageLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> };
});
const api = vi.hoisted(() => ({ users: vi.fn(), overview: vi.fn(), open: vi.fn(), checked: vi.fn(), marks: vi.fn() }));
vi.mock('../shared/api/users.js', () => ({ listUsers: api.users }));
vi.mock('../shared/api/employeeCard.js', () => ({ getEmployeeOverview: api.overview, openEmployeeCard: api.open, markEmployeeCardChecked: api.checked, listCardMarks: api.marks }));

import { AdminBadgePage } from './AdminBadgePage.js';

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
const TOKEN = 'a'.repeat(43);

beforeEach(() => {
  api.users.mockResolvedValue({ items: [{ id: 'u1', organizationId: 'o1', email: 'a@x.kz', firstName: 'Айгерим', lastName: 'Ахметова', status: 'active' }], total: 1, page: 1, pageSize: 200 });
  api.overview.mockResolvedValue({ subject: { id: 'u1', firstName: 'Айгерим', lastName: 'Ахметова', middleName: null, email: 'a@x.kz', phone: null, position: null, status: 'active', roles: ['learner'], department: null, lastLoginAt: null }, counts: { assigned: 0, completed: 0, overdue: 0, averageScore: null }, courses: [], history: [] });
  api.open.mockResolvedValue({ subject: { name: 'Ахметова Айгерим' } });
  api.checked.mockResolvedValue({ checked: true, at: '2026-12-25T10:00:00Z', userId: 'u1' });
  api.marks.mockResolvedValue({ items: [] });
});
afterEach(() => { container?.remove(); container = undefined; vi.clearAllMocks(); });

const typeInto = (input: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

describe('AdminBadgePage (stage 28.4)', () => {
  it('shows the badge of the person, an empty list of marks, and marks a person by the scanned code', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => { createRoot(container!).render(<MemoryRouter><AdminBadgePage /></MemoryRouter>); });
    const text = container.textContent!;
    expect(text).toContain('LearnSpace');
    expect(text).toContain('Ахметова Айгерим');
    expect(text).toContain('Бейдж ещё не выпущен.');
    expect(text).toContain('Отметок пока нет.');
    await act(async () => { Array.from(container!.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Сканировать QR')!.click(); });
    const dialog = document.querySelector('dialog[open]')!;
    const input = dialog.querySelector<HTMLInputElement>('input')!;
    const submit = () => act(async () => { Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === 'Отметить')!.click(); });
    await typeInto(input, 'не код');
    await submit();
    expect(dialog.textContent).toContain('Это не код бейджа.');
    expect(api.checked).not.toHaveBeenCalled();
    await typeInto(input, `https://app.example/badge#${TOKEN}`);
    // From now on the server has the mark: the table is read again after the scan.
    api.marks.mockResolvedValue({ items: [{ at: '2026-12-25T10:00:00Z' }] });
    await submit();
    expect(api.open).toHaveBeenCalledWith(TOKEN);
    expect(api.checked).toHaveBeenCalledWith(TOKEN);
    expect(container.textContent).toContain('Ахметова Айгерим');
    expect(container.textContent).not.toContain('Отметок пока нет.');
    expect(container.textContent).toContain('Присутствует на очном обучении');
    expect(api.marks).toHaveBeenLastCalledWith('u1');
  });
});
