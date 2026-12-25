// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getObjectAccess: vi.fn(), setObjectAccess: vi.fn(), listAccessCandidates: vi.fn(), listObjectComments: vi.fn(), addObjectComment: vi.fn(), deleteObjectComment: vi.fn(), listObjectHistory: vi.fn(),
}));
vi.mock('../api/objectAccess.js', () => api);

import { ObjectAccessDialog, ObjectCommentsDialog, ObjectHistoryDialog } from './ObjectDialogs.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => { await i18n.changeLanguage('ru'); });

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function render(node: React.ReactElement) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(node));
  await flush();
}
const button = (label: string) => Array.from(host?.querySelectorAll('button') ?? []).find((item) => item.textContent?.includes(label) || item.getAttribute('aria-label')?.includes(label));

describe('windows of an object', () => {
  it('saves the chosen people with their level, and shows the default as «всем с правом на раздел»', async () => {
    api.getObjectAccess.mockResolvedValue({ mode: 'all', level: 'edit', members: [] });
    api.setObjectAccess.mockResolvedValue({});
    api.listAccessCandidates.mockResolvedValue([{ id: 'u1', name: 'Иванова Мария', email: 'm@x.kz' }]);
    const onClose = vi.fn();
    await render(<ObjectAccessDialog id="c1" onClose={onClose} title="Курс" type="course" />);
    expect(host?.textContent).toContain('Доступ к объекту');
    expect(button('Всем с правом на раздел')?.getAttribute('aria-selected')).toBe('true');
    await act(async () => button('Только выбранным')?.click());
    const search = host?.querySelector('input[type="text"]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'Ива'); search.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)); });
    await act(async () => button('Иванова Мария')?.click());
    const level = host?.querySelector('select') as HTMLSelectElement;
    await act(async () => { level.value = 'edit'; level.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => button('Готово')?.click());
    await flush();
    expect(api.setObjectAccess).toHaveBeenCalledWith('course', 'c1', { mode: 'selected', members: [{ userId: 'u1', level: 'edit' }] });
    expect(onClose).toHaveBeenCalled();
  });

  it('does not let a person who may only open the object change its access', async () => {
    api.getObjectAccess.mockResolvedValue({ mode: 'selected', level: 'view', members: [] });
    await render(<ObjectAccessDialog id="c1" onClose={vi.fn()} title="Курс" type="course" />);
    expect((button('Готово') as HTMLButtonElement).disabled).toBe(true);
    expect(host?.textContent).toContain('менять доступ могут только');
  });

  it('writes a note and lists the notes', async () => {
    api.listObjectComments.mockResolvedValue([]);
    api.addObjectComment.mockResolvedValue({ id: 'm1' });
    await render(<ObjectCommentsDialog id="c1" onClose={vi.fn()} title="Курс" type="course" />);
    expect(host?.textContent).toContain('Комментариев пока нет');
    const field = host?.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field, 'Поправить урок 2'); field.dispatchEvent(new Event('input', { bubbles: true })); });
    api.listObjectComments.mockResolvedValue([{ id: 'm1', body: 'Поправить урок 2', createdAt: '2026-12-20T10:00:00Z', authorId: 'a', author: 'Админ', mine: true }]);
    await act(async () => button('Отправить')?.click());
    await flush();
    expect(api.addObjectComment).toHaveBeenCalledWith('course', 'c1', 'Поправить урок 2');
    expect(host?.textContent).toContain('Поправить урок 2');
    expect(host?.textContent).toContain('Админ');
  });

  it('shows who did what and when, with the words of the actions in the language of the person', async () => {
    api.listObjectHistory.mockResolvedValue({ total: 2, page: 1, pageSize: 50, items: [
      { id: 'h1', action: 'course.created', summary: 'Created the course', at: '2026-12-14T10:22:00Z', actor: 'Иванова Мария' },
      { id: 'h2', action: 'object_access.updated', summary: 'Limited the access to 2 people', at: '2026-12-15T10:22:00Z', actor: null },
    ] });
    await render(<ObjectHistoryDialog id="c1" onClose={vi.fn()} title="Курс" type="course" />);
    expect(host?.textContent).toContain('История изменений');
    expect(host?.textContent).toContain('Иванова Мария');
    expect(host?.textContent).toContain('Создал');
    expect(host?.textContent).toContain('Изменил доступ');
  });
});
