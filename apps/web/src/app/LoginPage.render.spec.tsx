import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { section } from '../i18n/textSections';

const loginResources = section('login');
import { getLoginErrorMessage } from '../shared/apiErrorFeedback';
import { ApiClientError } from '../shared/apiClient';
import { getLoginRedirectPath, LoginPage } from './LoginPage';

describe('LoginPage smoke', () => {
  it('renders the login form shell and production controls', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(html).toContain('name="organizationId"');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('value="ru"');
    expect(html).toContain('value="en"');
    expect(html).toContain('value="kk"');
    expect(html).toContain('value="zh"');
    expect(html).toContain('Забыли пароль?');
    expect(html).toContain('type="submit"');
  });

  it('provides complete login copy for every supported locale', () => {
    for (const locale of ['ru', 'en', 'kk', 'zh'] as const) {
      expect(loginResources[locale].title).toBeTruthy();
      expect(loginResources[locale].rememberMe).toBeTruthy();
      expect(loginResources[locale].forgotPassword).toBeTruthy();
      expect(loginResources[locale].forgotPasswordHelp).toBeTruthy();
      expect(loginResources[locale].errors.invalidCredentials).toBeTruthy();
      expect(loginResources[locale].errors.tooManyRequests).toBeTruthy();
    }
  });

  it('maps API login errors to user-facing messages', () => {
    const error = new ApiClientError('Invalid credentials', 401, {
      statusCode: 401,
      error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials' },
      path: '/api/v1/auth/login',
      timestamp: '2026-01-01T00:00:00.000Z',
    });

    for (const locale of ['ru', 'en', 'kk', 'zh'] as const) {
      const translate = (key: string, fallback: string) => {
        const errorKey = key.replace('login.errors.', '') as keyof typeof loginResources[typeof locale]['errors'];
        return loginResources[locale].errors[errorKey] ?? fallback;
      };
      expect(getLoginErrorMessage(error, translate)).toBe(loginResources[locale].errors.invalidCredentials);
    }
  });
});

describe('getLoginRedirectPath', () => {
  it('returns /learn by default', () => {
    expect(getLoginRedirectPath(null)).toBe('/learn');
  });

  it('returns /manager/dashboard for manager-only role', () => {
    expect(getLoginRedirectPath(null, { roles: ['manager'] })).toBe('/manager/dashboard');
  });

  it('prioritizes the admin workspace for users with the admin role', () => {
    expect(getLoginRedirectPath(null, { roles: ['manager', 'admin'] })).toBe('/admin');
  });

  it('returns from path when provided', () => {
    expect(getLoginRedirectPath({ from: { pathname: '/some/path' } }, { roles: ['manager'] })).toBe('/some/path');
  });

  it('returns /instructor/dashboard for instructor-only role', () => {
    expect(getLoginRedirectPath(null, { roles: ['instructor'] })).toBe('/instructor/dashboard');
  });

  it('returns /admin when instructor also has admin role', () => {
    expect(getLoginRedirectPath(null, { roles: ['instructor', 'admin'] })).toBe('/admin');
  });
});
