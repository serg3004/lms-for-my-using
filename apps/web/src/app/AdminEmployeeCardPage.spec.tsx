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
const api = vi.hoisted(() => ({ users: vi.fn(), overview: vi.fn(), courses: vi.fn(), assign: vi.fn() }));
vi.mock('../shared/api/users.js', () => ({ listUsers: api.users }));
vi.mock('../shared/api/employeeCard.js', () => ({ getEmployeeOverview: api.overview }));
vi.mock('../shared/api/courses.js', () => ({ listCourses: api.courses }));
vi.mock('../shared/api/assignments.js', () => ({ createAssignment: api.assign }));

import { AdminEmployeeCardPage } from './AdminEmployeeCardPage.js';

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  api.users.mockResolvedValue({ items: [{ id: 'u1', organizationId: 'o1', email: 'a@x.kz', firstName: 'Айгерим', lastName: 'Ахметова', status: 'active' }, { id: 'u2', organizationId: 'o1', email: 'b@x.kz', firstName: 'Бек', lastName: 'Сатов', status: 'active' }], total: 2, page: 1, pageSize: 200 });
  api.overview.mockResolvedValue({
    subject: { id: 'u2', firstName: 'Бек', lastName: 'Сатов', middleName: null, email: 'b@x.kz', phone: '+7 700 000', position: 'Кассир', status: 'active', roles: ['learner'], department: 'Продажи', lastLoginAt: null },
    counts: { assigned: 2, completed: 1, overdue: 1, averageScore: 88 },
    courses: [{ assignmentId: 'a1', title: 'Касса', status: 'overdue', progress: 40, dueAt: '2026-12-01T00:00:00Z' }, { assignmentId: 'a2', title: 'Сервис', status: 'done', progress: 100, dueAt: null }],
    history: [{ kind: 'test', title: 'Тест кассы', at: '2026-12-20T10:00:00Z', score: 88 }],
  });
  api.courses.mockResolvedValue({ items: [{ id: 'c1', title: 'Новый курс', status: 'published' }, { id: 'c2', title: 'Черновик', status: 'draft' }], total: 2, page: 1, pageSize: 200 });
  api.assign.mockResolvedValue({});
});
afterEach(() => { container?.remove(); container = undefined; vi.clearAllMocks(); });

async function render(path: string) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { createRoot(container!).render(<MemoryRouter initialEntries={[path]}><AdminEmployeeCardPage /></MemoryRouter>); });
  return container;
}

describe('AdminEmployeeCardPage (stage 28.4)', () => {
  it('opens the card of the person from the address and shows the banner, the four numbers, the courses and the history', async () => {
    const root = await render('/admin/employee-card?user=u2');
    expect(api.overview).toHaveBeenCalledWith('u2');
    const text = root.textContent!;
    expect(text).toContain('Сатов Бек');
    expect(text).toContain('Кассир · Продажи');
    for (const label of ['Назначено курсов', 'Завершено', 'Просрочено', 'Средний балл']) expect(text).toContain(label);
    expect(text).toContain('Касса');
    expect(text).toContain('Тест «Тест кассы»: 88%');
    expect(root.querySelector('a[href="/admin/badge?user=u2"]')).not.toBeNull();
  });

  it('assigns a published course to the person from the window «Назначить курс»', async () => {
    const root = await render('/admin/employee-card?user=u2');
    await act(async () => { Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Назначить курс')!.click(); });
    const select = document.querySelector<HTMLSelectElement>('#people-assign-course')!;
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['Выберите курс', 'Новый курс']);
    await act(async () => { select.value = 'c1'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { document.querySelector('form#people-assign-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(api.assign).toHaveBeenCalledWith({ organizationId: 'o1', courseId: 'c1', userId: 'u2' });
    expect(api.overview).toHaveBeenCalledTimes(2);
  });
});
