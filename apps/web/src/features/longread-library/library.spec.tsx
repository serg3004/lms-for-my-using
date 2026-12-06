// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../../shared/apiClient.js';
import { AttachFromLibrary } from './AttachFromLibrary.js';
import { CreateLongreadDialog } from './CreateLongreadDialog.js';
import { SaveTemplateDialog } from './SaveTemplateDialog.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, 'requestAnimationFrame', { writable: true, value: (callback: () => void) => { callback(); return 0; } });
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const api = vi.hoisted(() => ({ createLongread: vi.fn(), attachLongread: vi.fn(), listLongreads: vi.fn(), listLongreadTemplates: vi.fn(), deleteLongreadTemplate: vi.fn(), saveLongreadTemplate: vi.fn() }));
vi.mock('../../shared/api/longreads.js', () => api);

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}
const click = (element: Element | null | undefined) => act(async () => { (element as HTMLElement).click(); });
const button = (label: string) => Array.from(document.querySelectorAll('button')).find((node) => node.textContent === label);
async function mount(node: React.ReactNode) {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { createRoot(host).render(<MemoryRouter>{node}</MemoryRouter>); });
  await act(async () => { await Promise.resolve(); });
  return host;
}

describe('longread library dialogs (PR 551)', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); });
  beforeEach(() => { api.listLongreadTemplates.mockResolvedValue({ builtIn: [], organization: [] }); });

  it('creates a longread in the open folder from its title and refuses an empty title', async () => {
    api.createLongread.mockResolvedValue({ id: 'new', title: 'Safety' });
    const created = vi.fn();
    await mount(<CreateLongreadDialog open folderId="f1" onClose={vi.fn()} onCreated={created} />);
    await click(button('Создать и открыть'));
    expect(document.body.textContent).toContain('Введите название.');
    expect(api.createLongread).not.toHaveBeenCalled();
    await act(async () => { setValue(document.querySelector<HTMLInputElement>('dialog input')!, ' Safety '); });
    await click(button('Создать и открыть'));
    expect(api.createLongread).toHaveBeenCalledWith('Safety', 'f1');
    expect(created).toHaveBeenCalledWith({ id: 'new', title: 'Safety' });
  });

  it('offers the longreads the course does not use yet and uses the chosen one in the course', async () => {
    api.listLongreads.mockResolvedValue({ items: [{ id: 'l1', title: 'Safety' }, { id: 'l2', title: 'Onboarding' }], total: 2 });
    api.attachLongread.mockResolvedValue({});
    const attached = vi.fn();
    await mount(<AttachFromLibrary open courseId="c1" onClose={vi.fn()} onAttached={attached} />);
    expect(api.listLongreads).toHaveBeenCalledWith(expect.objectContaining({ excludeCourseId: 'c1' }));
    const select = document.querySelector<HTMLSelectElement>('dialog select')!;
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['Выберите лонгрид', 'Safety', 'Onboarding']);
    expect((button('Подключить в курс') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { setValue(select, 'l2'); });
    await click(button('Подключить в курс'));
    expect(api.attachLongread).toHaveBeenCalledWith('l2', { courseId: 'c1' });
    expect(attached).toHaveBeenCalled();
  });

  it('says so when the course already uses the longread', async () => {
    api.listLongreads.mockResolvedValue({ items: [{ id: 'l1', title: 'Safety' }], total: 1 });
    api.attachLongread.mockRejectedValue(new ApiClientError('conflict', 409));
    await mount(<AttachFromLibrary open courseId="c1" onClose={vi.fn()} onAttached={vi.fn()} />);
    await act(async () => { setValue(document.querySelector<HTMLSelectElement>('dialog select')!, 'l1'); });
    await click(button('Подключить в курс'));
    expect(document.body.textContent).toContain('Курс уже использует этот лонгрид.');
  });

  it('creates a longread from a chosen template and lets its author delete an organization template (PR 598)', async () => {
    api.listLongreadTemplates.mockResolvedValue({
      builtIn: [{ id: 'builtin:instruction', name: 'Инструкция', description: 'Шаги', accent: '#0B5CAD', icon: '🦺', chapterCount: 4, chapterTitles: [], preview: '' }],
      organization: [{ id: 't1', name: 'Мой шаблон', description: null, chapterCount: 2, chapterTitles: [], preview: 'Начало', createdAt: '2026-12-02', canDelete: true }],
    });
    api.createLongread.mockResolvedValue({ id: 'new', title: 'Safety' });
    await mount(<CreateLongreadDialog open folderId={null} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(document.body.textContent).toContain('Инструкция');
    expect(document.body.textContent).toContain('Мой шаблон');
    await act(async () => { setValue(document.querySelector<HTMLInputElement>('dialog input[type="text"], dialog input:not([type])')!, 'Safety'); });
    await click(document.querySelectorAll<HTMLInputElement>('dialog input[type="radio"]')[1]);
    await click(button('Создать и открыть'));
    expect(api.createLongread).toHaveBeenCalledWith('Safety', null, { templateId: 'builtin:instruction', language: 'ru' });
    api.deleteLongreadTemplate.mockResolvedValue({ id: 't1' });
    await click(button('Удалить шаблон'));
    expect(api.deleteLongreadTemplate).toHaveBeenCalledWith('t1');
    expect(document.body.textContent).not.toContain('Мой шаблон');
  });

  it('still creates a blank longread when templates cannot be loaded (PR 598)', async () => {
    api.listLongreadTemplates.mockRejectedValue(new Error('offline'));
    api.createLongread.mockResolvedValue({ id: 'n', title: 'A' });
    await mount(<CreateLongreadDialog open folderId={null} onClose={vi.fn()} onCreated={vi.fn()} />);
    await act(async () => { setValue(document.querySelector<HTMLInputElement>('dialog input')!, 'A'); });
    await click(button('Создать и открыть'));
    expect(api.createLongread).toHaveBeenCalledWith('A', null);
  });

  it('saves the longread as a template and says what it does not hold (PR 598)', async () => {
    api.saveLongreadTemplate.mockResolvedValue({ id: 't', name: 'N' });
    await mount(<SaveTemplateDialog longreadId="l1" defaultName="Охрана труда" onClose={vi.fn()} />);
    expect(document.body.textContent).toContain('Файлы, тесты, результаты');
    await click(button('Сохранить шаблон'));
    expect(api.saveLongreadTemplate).toHaveBeenCalledWith('l1', { name: 'Охрана труда', language: 'ru' });
    expect(document.body.textContent).toContain('Шаблон сохранён');
  });

  it('says so when the organization has too many templates (PR 598)', async () => {
    api.saveLongreadTemplate.mockRejectedValue(new ApiClientError('limit', 409));
    await mount(<SaveTemplateDialog longreadId="l1" defaultName="A" onClose={vi.fn()} />);
    await click(button('Сохранить шаблон'));
    expect(document.body.textContent).toContain('слишком много шаблонов');
  });
});
