// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LongreadAssignDialog } from './LongreadAssignDialog.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, 'requestAnimationFrame', { writable: true, value: (callback: () => void) => { callback(); return 0; } });
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const api = vi.hoisted(() => ({ assignLongread: vi.fn(), listLongreadAssigned: vi.fn(), setLongreadLink: vi.fn() }));
vi.mock('../../shared/api/longreads.js', () => api);
vi.mock('../../shared/api/users.js', () => ({ listUsers: vi.fn().mockResolvedValue({ items: [{ id: 'u1', firstName: 'Ann', lastName: 'Lee', email: 'ann@example.invalid' }] }) }));
vi.mock('../../shared/api/departments.js', () => ({ listDepartments: vi.fn().mockResolvedValue({ items: [{ id: 'd1', name: 'Sales' }] }) }));
vi.mock('../../shared/apiClient.js', () => ({ apiRequest: vi.fn().mockResolvedValue([{ id: 'g1', name: 'Team A' }]) }));

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}
const button = (label: string) => Array.from(document.querySelectorAll('button')).find((node) => node.textContent === label);
async function mount(manager = false) {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { createRoot(host).render(<LongreadAssignDialog longread={{ id: 'l1', title: 'Safety' }} onClose={vi.fn()} manager={manager} />); });
  await act(async () => { await Promise.resolve(); });
}

describe('longread assignment dialog (PR 552)', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); });

  it('gives the longread to a person with a due date and lists who has it', async () => {
    api.listLongreadAssigned.mockResolvedValue({ linkEnabled: false, items: [{ userId: 'u1', name: 'Lee Ann', dueAt: '2030-01-02T10:00:00.000Z', status: 'in_progress' }] });
    api.assignLongread.mockResolvedValue({ assigned: 1, changed: 1 });
    await mount();
    expect(document.body.textContent).toContain('Lee Ann');
    expect(document.body.textContent).toContain('читает');
    const [target, recipient] = Array.from(document.querySelectorAll<HTMLSelectElement>('dialog select'));
    expect(Array.from(target!.options).map((option) => option.value)).toEqual(['user', 'group', 'department']);
    await act(async () => { setValue(recipient!, 'u1'); setValue(document.querySelector<HTMLInputElement>('dialog input[type="datetime-local"]')!, '2030-01-02T10:00'); });
    await act(async () => { button('Назначить')!.closest('form')!.requestSubmit(); });
    expect(api.assignLongread).toHaveBeenCalledWith('l1', { target: 'user', targetId: 'u1', dueAt: new Date('2030-01-02T10:00').toISOString() });
    expect(document.body.textContent).toContain('Назначено сотрудникам: 1');
  });

  it('creates a link with a QR code and revokes it', async () => {
    api.listLongreadAssigned.mockResolvedValue({ linkEnabled: true, items: [] });
    api.setLongreadLink.mockResolvedValueOnce({ token: 'a'.repeat(43) }).mockResolvedValueOnce({ token: null });
    await mount();
    expect(document.body.textContent).toContain('Сейчас есть действующая ссылка.');
    await act(async () => { button('Создать новую ссылку')!.click(); });
    expect(api.setLongreadLink).toHaveBeenCalledWith('l1', true);
    expect(document.querySelector<HTMLInputElement>('dialog input[readonly]')!.value).toContain(`/learn/longreads/l1?token=${'a'.repeat(43)}`);
    expect(document.querySelector('dialog img')).not.toBeNull();
    await act(async () => { button('Отозвать ссылку')!.click(); });
    expect(api.setLongreadLink).toHaveBeenLastCalledWith('l1', false);
    expect(document.querySelector('dialog img')).toBeNull();
    expect(document.body.textContent).toContain('Ссылка отозвана.');
  });

  it('offers a manager only people and groups and no link', async () => {
    api.listLongreadAssigned.mockResolvedValue({ linkEnabled: false, items: [] });
    await mount(true);
    const target = document.querySelector<HTMLSelectElement>('dialog select')!;
    expect(Array.from(target.options).map((option) => option.value)).toEqual(['user', 'group']);
    expect(button('Создать новую ссылку')).toBeUndefined();
  });
});
