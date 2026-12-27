import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/session.js', () => {
  const session = {
    currentUser: { id: 'manager-1', organizationId: 'org-1', email: 'manager@demo.com', firstName: 'Нур', lastName: 'Ахметов', middleName: null, position: null, shift: null, phone: null, status: 'active', locale: 'ru', timezone: 'UTC', roles: ['manager'] },
    status: 'authenticated', refreshUser: vi.fn(),
  };
  return { useSession: () => session, useOptionalSession: () => session };
});

const reactMocks = vi.hoisted(() => ({
  useEffect: vi.fn(),
  useState: vi.fn(),
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');

  return {
    ...actual,
    useEffect: reactMocks.useEffect,
    useState: reactMocks.useState,
  };
});

import { ManagerDashboardPage } from './ManagerDashboardPage';
import { ManagerOverduePage } from './ManagerOverduePage';
import { ManagerTeamPage } from './ManagerTeamPage';
import { MemoryRouter } from 'react-router-dom';

function useLoadingState() {
  reactMocks.useState.mockImplementation((initialState: unknown) => [typeof initialState === 'function' ? (initialState as () => unknown)() : initialState, vi.fn()]);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Manager pages smoke tests', () => {
  it('ManagerDashboardPage renders without crashing in loading state', () => {
    useLoadingState();
    expect(() => renderToStaticMarkup(<MemoryRouter><ManagerDashboardPage /></MemoryRouter>)).not.toThrow();
  });

  it('ManagerTeamPage renders without crashing in loading state', () => {
    useLoadingState();
    expect(() => renderToStaticMarkup(<MemoryRouter><ManagerTeamPage /></MemoryRouter>)).not.toThrow();
  });

  it('ManagerOverduePage renders without crashing in loading state', () => {
    reactMocks.useState.mockImplementation((initial: unknown) => [initial, vi.fn()]);
    expect(() => renderToStaticMarkup(<MemoryRouter><ManagerOverduePage /></MemoryRouter>)).not.toThrow();
  });
});
