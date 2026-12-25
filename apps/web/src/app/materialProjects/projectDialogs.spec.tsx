// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  addProjectMember: vi.fn(), deleteProject: vi.fn(), listCandidates: vi.fn().mockResolvedValue([]), removeProjectMember: vi.fn(), setProjectMemberRole: vi.fn(), updateProject: vi.fn().mockResolvedValue({}),
}));
vi.mock('../../shared/api/materialProjects.js', () => api);
vi.mock('../../shared/api/courses.js', () => ({ listCourseSummaries: vi.fn().mockResolvedValue({ items: [{ id: 'c1', title: 'Адаптация' }, { id: 'c2', title: 'Склад' }], page: 1, pageSize: 100, total: 2 }) }));
vi.mock('../../shared/api/materialLibrary.js', () => ({ listMaterialLibrary: vi.fn().mockResolvedValue([{ id: 'm1', title: 'Положение', status: 'active' }, { id: 'm2', title: 'Старое', status: 'archived' }]) }));
vi.mock('../../shared/api/assessments.js', () => ({ listAssessments: vi.fn().mockResolvedValue([]) }));
vi.mock('../../shared/api/checklists.js', () => ({ listChecklists: vi.fn().mockResolvedValue([]) }));
vi.mock('../../shared/api/longreads.js', () => ({ listLongreads: vi.fn().mockRejectedValue(new Error('off')) }));

import { ManageDialog, NameDialog, PickerDialog } from './projectDialogs.js';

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
const type = async (input: HTMLInputElement, value: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });

describe('windows of a learning-materials project', () => {
  it('creates a folder with the chosen colour', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render(<NameDialog label="Название" onClose={vi.fn()} onSubmit={onSubmit} open submitLabel="Создать" title="Создать: Папка" withColor />);
    await type(host?.querySelector('input.lr-input') as HTMLInputElement, 'Касса');
    await act(async () => button('Индиго')?.click());
    expect(host?.querySelectorAll('.lr-fcb')).toHaveLength(12);
    await act(async () => { host?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(onSubmit).toHaveBeenCalledWith('Касса', '', 'indigo');
  });

  it('asks the address only for a link', async () => {
    await render(<NameDialog label="Название" onClose={vi.fn()} onSubmit={vi.fn()} open submitLabel="Создать" title="Создать: Ссылка" withUrl />);
    expect(host?.querySelector('input[type="url"]')).not.toBeNull();
    expect(host?.querySelector('.lr-fcb')).toBeNull();
  });

  it('adds several existing objects at once and leaves out archived materials', async () => {
    const onPick = vi.fn().mockResolvedValue(undefined);
    await render(<PickerDialog onClose={vi.fn()} onPick={onPick} open />);
    expect(host?.textContent).toContain('Курсы');
    expect(host?.textContent).toContain('Материалы');
    expect(host?.textContent).not.toContain('Старое');
    const boxes = Array.from(host?.querySelectorAll<HTMLInputElement>('.lr-ck input') ?? []);
    expect(boxes).toHaveLength(3);
    await act(async () => boxes[0]?.click());
    await act(async () => boxes[2]?.click());
    await act(async () => button('Добавить выбранное')?.click());
    expect(onPick).toHaveBeenCalledWith([
      { kind: 'course', title: 'Адаптация', refType: 'course', refId: 'c1' },
      { kind: 'material', title: 'Положение', refType: 'material', refId: 'm1' },
    ]);
  });

  it('switches the access of the whole organization in the management window', async () => {
    const project = { id: 'p1', name: 'Онбординг', orgAccess: 'none' as const, role: 'owner' as const, members: [{ userId: 'u1', name: 'Ахметова Айгерим', email: 'a@x.kz', role: 'owner' as const }] };
    await render(<ManageDialog onChanged={vi.fn()} onClose={vi.fn()} onDeleted={vi.fn()} open project={project} />);
    expect(host?.textContent).toContain('Ахметова Айгерим');
    await act(async () => button('Просмотр всем')?.click());
    expect(api.updateProject).toHaveBeenCalledWith('p1', { orgAccess: 'view' });
  });
});
