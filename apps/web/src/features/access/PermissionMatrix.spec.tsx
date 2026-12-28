// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from 'i18next';

import '../../i18n/index.js';
import { PermissionMatrix } from './PermissionMatrix.js';

const server = vi.hoisted(() => ({ enabled: true, saved: [] as unknown[] }));

vi.mock('../../shared/session.js', () => ({ useSession: () => ({ currentUser: { id: 'u1', organizationId: 'org', roles: ['admin'] } }) }));
vi.mock('../../shared/adminPage.js', async (original) => ({ ...(await original<object>()), AdminPageLayout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../../shared/apiClient.js', async (original) => ({
  ...(await original<object>()),
  apiRequest: async (path: string, init?: RequestInit) => {
    if (path === '/role-rights') {
      if (init?.method === 'PUT') server.saved.push(JSON.parse(String(init.body)));
      return { roles: [
        { key: 'mentor', system: true, userCount: 0, rights: [] },
        { key: 'c1', system: false, name: 'Registrar', userCount: 1, rights: [] },
      ] };
    }
    return { items: [], total: 0, page: 1, pageSize: 200 };
  },
}));

vi.mock('../../shared/api/organizations.js', () => ({ getOrganizationFeatures: async () => ({ longreadEnabled: false, customRolesEnabled: server.enabled }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeAll(async () => { await i18n.changeLanguage('ru'); });
beforeEach(() => {
  server.enabled = true;
  server.saved = [];
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const open = async () => { await act(async () => root.render(<PermissionMatrix highlight="" />)); };
const button = (name: string) => [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === name)!;

describe('matrix «Роли и права»', () => {
  it('sends only the changed ticks when saved', async () => {
    await open();
    const tick = [...host.querySelectorAll<HTMLInputElement>('input.ac-tick')].find((item) => !item.disabled)!;
    act(() => tick.click());
    await act(async () => button('Сохранить').click());
    expect(server.saved).toEqual([{ changes: [{ role: expect.any(String), right: expect.any(String), granted: true }] }]);
  });

  it('warns that own roles give nothing while they are switched off, and says nothing while they are on', async () => {
    await open();
    expect(host.textContent).not.toContain('Индивидуальные роли');
    act(() => root.unmount());
    server.enabled = false;
    root = createRoot(host);
    await open();
    expect(host.textContent).toContain('Индивидуальные роли выключены');
  });
});
