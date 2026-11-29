// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ resetLongreadProgress: vi.fn(), listDepartments: vi.fn(), listUsers: vi.fn() }));
vi.mock('../../shared/api/longreads.js', () => ({ resetLongreadProgress: api.resetLongreadProgress }));
vi.mock('../../shared/api/departments.js', () => ({ listDepartments: api.listDepartments }));
vi.mock('../../shared/api/users.js', () => ({ listUsers: api.listUsers }));

import { ResetProgress } from './ResetProgress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => {
  await i18n.changeLanguage('ru');
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
});
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const info = { id: 'l1', title: 'Охрана труда', createdBy: null, draftRevision: 1, published: true, otherCourses: 0, placements: [{ id: 'p1', courseId: 'c1', courseTitle: 'Курс 1', lessonId: 'x', order: 0, required: true, status: 'published' as const }] };

describe('ResetProgress (PR 548)', () => {
  it('sends the chosen place and department only after confirmation', async () => {
    api.listDepartments.mockResolvedValue({ items: [{ id: 'd1', name: 'Склад' }], page: 1, pageSize: 100, total: 1 });
    api.resetLongreadProgress.mockResolvedValue({ reset: 3, skipped: 1 });
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => root?.render(<ResetProgress info={info} />));
    await flush();
    const [place, department] = Array.from(host.querySelectorAll('select')) as HTMLSelectElement[];
    const reset = Array.from(host.querySelectorAll('button')).find((button) => button.textContent === 'Сбросить прогресс') as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    const choose = (select: HTMLSelectElement, value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await choose(place!, 'c1'); await choose(department!, 'd1');
    expect(reset.disabled).toBe(false);
    await act(async () => reset.click());
    expect(api.resetLongreadProgress).not.toHaveBeenCalled();
    const confirm = Array.from(document.querySelectorAll('dialog button')).find((button) => button.textContent === 'Сбросить прогресс') as HTMLButtonElement;
    await act(async () => confirm.click());
    await flush();
    expect(api.resetLongreadProgress).toHaveBeenCalledWith('l1', { courseId: 'c1', userIds: [], departmentIds: ['d1'], includeDescendants: false });
    expect(host.textContent).toContain('Сброшено: 3, пропущено: 1');
  });
});
