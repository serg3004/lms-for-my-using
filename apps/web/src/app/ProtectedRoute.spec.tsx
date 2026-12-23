import '../i18n/index.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { ApiClientError } from '../shared/apiClient';
import type { CurrentUser } from '../shared/api/types';
import { SessionProvider } from '../shared/session';
import {
  getProtectedRouteAuthState,
  getProtectedRouteErrorState,
  isProtectedRoutePath,
  ProtectedRoute,
} from './ProtectedRoute';

const currentUser: CurrentUser = {
  id: 'user-1',
  organizationId: 'org-1',
  email: 'learner@example.com',
  firstName: 'Learner',
  lastName: 'User',
  middleName: null,
  position: null,
  shift: null,
  phone: null,
  status: 'active',
  locale: 'en',
  timezone: 'UTC',
  roles: ['learner'],
};

describe('ProtectedRoute', () => {
  it('renders loading state for protected paths before auth resolves', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/learn']}>
        <SessionProvider authenticated>
          <ProtectedRoute protectedPathPrefixes={['/learn']}>
            <p>Protected content</p>
          </ProtectedRoute>
        </SessionProvider>
      </MemoryRouter>,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('Страница загружается...');
  });

  it('renders children immediately for unprotected paths', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/login']}>
        <SessionProvider authenticated={false}>
          <ProtectedRoute protectedPathPrefixes={['/learn']}>
            <p>Public content</p>
          </ProtectedRoute>
        </SessionProvider>
      </MemoryRouter>,
    );

    expect(html).toContain('Public content');
  });

  it('matches only exact protected roots and their child paths', () => {
    expect(isProtectedRoutePath('/learn', ['/learn', '/admin'])).toBe(true);
    expect(isProtectedRoutePath('/learn/courses', ['/learn', '/admin'])).toBe(true);
    expect(isProtectedRoutePath('/admin', ['/learn', '/admin'])).toBe(true);
    expect(isProtectedRoutePath('/admin/users', ['/learn', '/admin'])).toBe(true);
  });

  it('does not match sibiling paths with a protected prefix', () => {
    expect(isProtectedRoutePath('/learning', ['/learn', '/admin'])).toBe(false);
    expect(isProtectedRoutePath('/admin-tools', ['/learn', '/admin'])).toBe(false);
  });

  it('resolves authenticated state when access is allowed', () => {
    expect(getProtectedRouteAuthState(currentUser, (user) => user.roles.includes('learner'))).toBe('authenticated');
  });

  it('resolves forbidden state when access is denied', () => {
    expect(getProtectedRouteAuthState(currentUser, (user) => user.roles.includes('admin'))).toBe('forbidden');
  });

  it('resolves unauthenticated state for 401 API failures', () => {
    expect(getProtectedRouteErrorState(new ApiClientError('Unauthorized', 401))).toBe('unauthenticated');
  });

  it('resolves unauthenticated state for network and server failures', () => {
    expect(getProtectedRouteErrorState(new Error('offline'))).toBe('unauthenticated');
    expect(getProtectedRouteErrorState(new ApiClientError('Unavailable', 503))).toBe('unauthenticated');
  });

  it('allows authenticated users when no role predicate is supplied', () => {
    expect(getProtectedRouteAuthState(currentUser)).toBe('authenticated');
  });
});
