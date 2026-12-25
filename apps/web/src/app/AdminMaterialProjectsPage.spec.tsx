// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listProjects: vi.fn(), getProject: vi.fn(), listProjectItems: vi.fn(), createProject: vi.fn(), createProjectItem: vi.fn(), deleteProjectItem: vi.fn(),
  renameProjectItem: vi.fn(), restoreProjectItem: vi.fn(), setProjectItemFavorite: vi.fn(), listRecentItems: vi.fn(), listFavoriteItems: vi.fn(), listTrashItems: vi.fn(),
}));
vi.mock('../shared/api/materialProjects.js', () => api);
vi.mock('../shared/api/courses.js', () => ({ listCourseSummaries: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 50, total: 0 }), createCourse: vi.fn() }));
vi.mock('../shared/session.js', () => ({ useSession: () => ({ currentUser: { id: 'a1', organizationId: 'org1', roles: ['admin'] } }), useOptionalSession: () => null }));

import { AdminMaterialProjectsPage } from './AdminMaterialProjectsPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  await i18n.changeLanguage('ru');
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show(role: 'owner' | 'viewer') {
  api.listProjects.mockResolvedValue({ items: [{ id: 'p1', name: 'Онбординг', orgAccess: 'none', role, members: [], memberCount: 1 }] });
  api.getProject.mockResolvedValue({ id: 'p1', name: 'Онбординг', orgAccess: 'none', role, members: [{ userId: 'a1', name: 'Админ', email: 'a@x.kz', role: 'owner' }] });
  api.listProjectItems.mockResolvedValue({ items: [], path: [] });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/admin/material-projects?p=p1']}><AdminMaterialProjectsPage /></MemoryRouter>));
  await flush();
}

describe('Учебные материалы', () => {
  it('shows an empty project with «Создать» and «Добавить существующее» to the owner', async () => {
    await show('owner');
    expect(host?.textContent).toContain('Здесь пока пусто');
    const labels = Array.from(host?.querySelectorAll('.lm-main button') ?? []).filter((button) => !button.closest('dialog')).map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(labels.some((label) => label?.includes('Создать'))).toBe(true);
    expect(labels).toContain('Добавить существующее');
    expect(labels).toContain('Добавить участников');
    expect(labels).toContain('Действия проекта');
  });

  it('does not offer «Создать» to a reader', async () => {
    await show('viewer');
    expect(host?.textContent).toContain('В этом проекте пока ничего нет.');
    const labels = Array.from(host?.querySelectorAll('.lm-main button') ?? []).filter((button) => !button.closest('dialog')).map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(labels.some((label) => label?.includes('Создать'))).toBe(false);
    expect(labels).not.toContain('Добавить существующее');
  });
});
