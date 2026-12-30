// @vitest-environment jsdom
import '../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminLongreadsPage } from './AdminLongreadsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, 'requestAnimationFrame', { writable: true, value: (callback: () => void) => { callback(); return 0; } });
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const api = vi.hoisted(() => ({ deleteLongread: vi.fn(), listLongreads: vi.fn(), listLibraryFolders: vi.fn(), listCourses: vi.fn() }));
vi.mock('../shared/api/longreads.js', () => ({ listLongreads: api.listLongreads, deleteLongread: api.deleteLongread }));
vi.mock('../shared/api/courses.js', () => ({ listCourses: api.listCourses }));
vi.mock('../shared/api/libraryFolders.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../shared/api/libraryFolders.js')>(), listLibraryFolders: api.listLibraryFolders }));

const longread = (id: string, title: string, folderId: string | null, published: boolean, courses: string[] = []) =>
  ({ id, title, folderId, createdBy: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', published, courses: courses.map((name, i) => ({ id: `${id}-${i}`, title: name })) });
const folder = { id: 'f1', name: 'Training', parentId: null, color: 'purple', childFolderCount: 0, itemCount: 1, totalItemCount: 1, canManage: true };

const confirmButton = () => {
  const dialog = Array.from(document.querySelectorAll('dialog')).find((d) => d.textContent?.includes('Удалить лонгрид?'))!;
  return Array.from(dialog.querySelectorAll('button')).find((node) => node.textContent === 'Удалить') as HTMLElement;
};

const mountedRoots: ReturnType<typeof createRoot>[] = [];

async function mount(path = '/admin/longreads') {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  mountedRoots.push(root);
  await act(async () => { root.render(<MemoryRouter initialEntries={[path]}><AdminLongreadsPage /></MemoryRouter>); });
  await act(async () => { await Promise.resolve(); });
  return host;
}

/** PR 637: the row actions live in the «⋯» menu. */
async function openMenu(host: HTMLElement, id: string) {
  await act(async () => { host.querySelector<HTMLElement>(`tr[data-row-key="item:${id}"] [aria-haspopup="menu"]`)!.click(); });
}

describe('AdminLongreadsPage (PR 550)', () => {
  beforeEach(() => {
    // The library opens with cards, as the reference; these checks read the rows of the table.
    localStorage.setItem('lms.view.longreads', 'table');
    const all = [longread('l1', 'Safety', 'f1', true, ['Course A', 'Course B']), longread('l2', 'Onboarding', null, false)];
    // The server filters; the mock does the same for the few parameters the page sends.
    api.listLongreads.mockImplementation(async (query: { search?: string; folderId?: string; status?: string }) => {
      const items = all.filter((item) => (query.folderId === undefined || (query.folderId === 'root' ? item.folderId === null : item.folderId === query.folderId)) && (!query.search || item.title.toLowerCase().includes(query.search.toLowerCase())) && (!query.status || (query.status === 'published') === item.published));
      return { items, total: items.length, page: 1, perPage: 50, counts: { all: all.length, published: 1, draft: 1 } };
    });
    api.listCourses.mockResolvedValue({ items: [{ id: 'c1', title: 'Course A' }], total: 1 });
    api.listLibraryFolders.mockResolvedValue({ folders: [folder], rootItemCount: 1, itemCount: 2 });
  });
  afterEach(async () => { await act(async () => { mountedRoots.splice(0).forEach((root) => root.unmount()); }); document.body.innerHTML = ''; localStorage.clear(); vi.clearAllMocks(); });

  it('shows the root level: the folder row and the longread that lies in no folder, with state and courses', async () => {
    const host = await mount();
    const rows = Array.from(host.querySelectorAll('tbody tr')).map((tr) => tr.getAttribute('data-row-key'));
    expect(rows).toEqual(['folder:f1', 'item:l2']);
    expect(host.querySelector('tr[data-row-key="item:l2"]')?.textContent).toContain('Черновик');
    expect(host.querySelector('tr[data-row-key="item:l2"] a')?.getAttribute('href')).toBe('/admin/longreads/l2');
  });

  it('shows the longreads of the open folder with the number of courses', async () => {
    const host = await mount('/admin/longreads?folder=f1');
    const rows = Array.from(host.querySelectorAll('tbody tr')).map((tr) => tr.getAttribute('data-row-key'));
    expect(rows).toEqual(['item:l1']);
    expect(host.querySelector('tr[data-row-key="item:l1"]')?.textContent).toContain('В курсах: 2');
    expect(host.querySelector('tr[data-row-key="item:l1"]')?.textContent).toContain('Опубликован');
  });

  it('searches every folder by title and keeps folder rows out of the way', async () => {
    const host = await mount();
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    vi.useFakeTimers();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'safe');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // The typed text reaches the address first; the debounce starts from there.
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    vi.useRealTimers();
    await act(async () => { await Promise.resolve(); });
    expect(api.listLongreads).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'safe' }), expect.anything());
    expect(api.listLongreads.mock.calls.at(-1)![0]).not.toHaveProperty('folderId');
    expect(Array.from(host.querySelectorAll('tbody tr')).map((tr) => tr.getAttribute('data-row-key'))).toEqual(['item:l1']);
  });

  it('asks the server for the open folder at the root, and filters by state across the whole library', async () => {
    const host = await mount();
    expect(api.listLongreads.mock.calls.at(-1)![0]).toMatchObject({ folderId: 'root', sort: 'updatedAt', page: 1, perPage: 50 });
    const select = Array.from(host.querySelectorAll('label')).find((label) => label.textContent?.startsWith('Статус'))!.querySelector('select')!;
    // With a folder on this level the server's counts would leave its longreads out, so the states carry no numbers.
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['Все статусы', 'Опубликованные', 'Черновики']);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'draft');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(api.listLongreads.mock.calls.at(-1)![0]).toMatchObject({ status: 'draft' });
    expect(api.listLongreads.mock.calls.at(-1)![0]).not.toHaveProperty('folderId');
  });

  it('offers to use a longread in a course from its row menu', async () => {
    const host = await mount();
    await openMenu(host, 'l2');
    const button = Array.from(host.querySelectorAll('tr[data-row-key="item:l2"] [role="menuitem"]')).find((node) => node.textContent === 'Подключить в курс')!;
    await act(async () => { (button as HTMLElement).click(); });
    expect(document.body.textContent).toContain('Подключить «Onboarding» в курс');
  });

  it('names every filter with a visible label and offers to reset them', async () => {
    const host = await mount();
    const labels = Array.from(host.querySelectorAll('.lr-list-filters > label')).map((label) => label.firstChild?.textContent);
    expect(labels).toEqual(['Поиск лонгридов', 'Статус', 'Курс', 'Сортировка']);
    expect(Array.from(host.querySelectorAll('.lr-list-filters > button'))).toHaveLength(0);
    const select = Array.from(host.querySelectorAll('label')).find((label) => label.textContent?.startsWith('Статус'))!.querySelector('select')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'draft'); select.dispatchEvent(new Event('change', { bubbles: true })); });
    const reset = host.querySelector<HTMLButtonElement>('.lr-list-filters > button')!;
    expect(reset.textContent).toBe('Сбросить фильтры');
    await act(async () => { reset.click(); });
    expect(api.listLongreads.mock.calls.at(-1)![0]).not.toHaveProperty('status');
  });

  it('deletes a longread after confirmation and reloads the list', async () => {
    api.deleteLongread.mockResolvedValue({ id: 'l2' });
    const host = await mount();
    const row = 'tr[data-row-key="item:l2"]';
    await openMenu(host, 'l2');
    await act(async () => { (host.querySelector(`${row} [aria-label="Удалить лонгрид «Onboarding»"]`) as HTMLElement).click(); });
    expect(document.body.textContent).toContain('Удалить лонгрид?');
    const calls = api.listLongreads.mock.calls.length;
    await act(async () => { confirmButton().click(); });
    expect(api.deleteLongread).toHaveBeenCalledWith('l2');
    expect(api.listLongreads.mock.calls.length).toBeGreaterThan(calls);
  });

  it('says why a longread used in a course is not deleted', async () => {
    const { ApiClientError } = await import('../shared/apiClient.js');
    api.deleteLongread.mockRejectedValue(new ApiClientError('Conflict', 409));
    const host = await mount('/admin/longreads?folder=f1');
    await openMenu(host, 'l1');
    await act(async () => { (host.querySelector('tr[data-row-key="item:l1"] [aria-label="Удалить лонгрид «Safety»"]') as HTMLElement).click(); });
    expect(document.body.textContent).toContain('Course A, Course B');
    await act(async () => { confirmButton().click(); });
    expect(Array.from(document.querySelectorAll('dialog')).find((d) => d.textContent?.includes('Удалить лонгрид?'))?.querySelector('[role="alert"]')?.textContent).toContain('подключён к курсу');
  });
});
