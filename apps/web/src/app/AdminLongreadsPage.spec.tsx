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

const api = vi.hoisted(() => ({ listLongreads: vi.fn(), listLibraryFolders: vi.fn() }));
vi.mock('../shared/api/longreads.js', () => ({ listLongreads: api.listLongreads }));
vi.mock('../shared/api/libraryFolders.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../shared/api/libraryFolders.js')>(), listLibraryFolders: api.listLibraryFolders }));

const longread = (id: string, title: string, folderId: string | null, published: boolean, courses: string[] = []) =>
  ({ id, title, folderId, createdBy: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', published, courses: courses.map((name, i) => ({ id: `${id}-${i}`, title: name })) });
const folder = { id: 'f1', name: 'Training', parentId: null, color: 'purple', childFolderCount: 0, itemCount: 1, totalItemCount: 1, canManage: true };

async function mount(path = '/admin/longreads') {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { createRoot(host).render(<MemoryRouter initialEntries={[path]}><AdminLongreadsPage /></MemoryRouter>); });
  await act(async () => { await Promise.resolve(); });
  return host;
}

describe('AdminLongreadsPage (PR 550)', () => {
  beforeEach(() => {
    api.listLongreads.mockResolvedValue([longread('l1', 'Safety', 'f1', true, ['Course A', 'Course B']), longread('l2', 'Onboarding', null, false)]);
    api.listLibraryFolders.mockResolvedValue({ folders: [folder], rootItemCount: 1, itemCount: 2 });
  });
  afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); });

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
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'safe');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(Array.from(host.querySelectorAll('tbody tr')).map((tr) => tr.getAttribute('data-row-key'))).toEqual(['item:l1']);
  });
});
