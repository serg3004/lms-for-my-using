import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';

import { accessTokenLifetimeMs, refreshTokenLifetimeMs } from './auth.lifecycle.js';

export const accessTokenCookieName = 'lms_access_token';
export const csrfTokenCookieName = 'lms_csrf_token';
export const refreshTokenCookieName = 'lms_refresh_token';
export const csrfHeaderName = 'x-csrf-token';

const apiCookiePath = '/api/v1';
const csrfCookiePath = '/';
const refreshTokenCookiePath = '/api/v1/auth/refresh';
const csrfTokenByteLength = 32;
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

type HeaderValue = string | string[] | undefined;

export type AuthHeaders = {
  authorization?: HeaderValue;
  cookie?: HeaderValue;
  [csrfHeaderName]?: HeaderValue;
  'x-view-as'?: HeaderValue;
  'x-lms-portal'?: HeaderValue;
};

export type AuthCookieResponse = {
  cookie: (name: string, value: string, options: Record<string, unknown>) => void;
  clearCookie: (name: string, options: Record<string, unknown>) => void;
};

export type AccessTokenSource = 'bearer' | 'cookie';

export type ResolvedAccessToken = {
  token: string;
  source: AccessTokenSource;
};

function shouldUseSecureCookies() {
  return process.env.NODE_ENV === 'production';
}

function getFirstHeaderValue(value: HeaderValue) {
  return Array.isArray(value) ? value[0] : value;
}

function parseCookieHeader(cookieHeader: HeaderValue) {
  const cookie = getFirstHeaderValue(cookieHeader);

  if (!cookie) {
    return new Map<string, string>();
  }

  return new Map(
    cookie
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separatorIndex = part.indexOf('=');

        if (separatorIndex === -1) {
          return [part, ''] as const;
        }

        return [part.slice(0, separatorIndex), part.slice(separatorIndex + 1)] as const;
      }),
  );
}

function parseBearerToken(authorizationHeader: HeaderValue) {
  const authorization = getFirstHeaderValue(authorizationHeader);
  const bearerPrefix = 'Bearer ';

  if (!authorization?.startsWith(bearerPrefix)) {
    return undefined;
  }

  const token = authorization.slice(bearerPrefix.length).trim();

  return token || undefined;
}

function getCookieValue(cookieHeader: HeaderValue, cookieName: string) {
  return parseCookieHeader(cookieHeader).get(cookieName);
}

function hasMatchingCsrfToken(headers: AuthHeaders) {
  const headerToken = getFirstHeaderValue(headers[csrfHeaderName]);
  const cookieToken = getCookieValue(headers.cookie, csrfTokenCookieName);

  if (!headerToken || !cookieToken) {
    return false;
  }

  const headerTokenBuffer = Buffer.from(headerToken);
  const cookieTokenBuffer = Buffer.from(cookieToken);

  return headerTokenBuffer.length === cookieTokenBuffer.length && timingSafeEqual(headerTokenBuffer, cookieTokenBuffer);
}

export function createCsrfToken() {
  return randomBytes(csrfTokenByteLength).toString('hex');
}

export function resolveRefreshToken(headers: AuthHeaders): string | undefined {
  return getCookieValue(headers.cookie, refreshTokenCookieName);
}

export function resolveAccessToken(headers: AuthHeaders): ResolvedAccessToken {
  const bearerToken = parseBearerToken(headers.authorization);

  if (bearerToken) {
    return { token: bearerToken, source: 'bearer' };
  }

  const cookieToken = getCookieValue(headers.cookie, accessTokenCookieName);

  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }

  throw new UnauthorizedException('Missing bearer token');
}

export function assertValidCsrf(headers: AuthHeaders, method: string | undefined, tokenSource: AccessTokenSource) {
  if (tokenSource !== 'cookie' || safeMethods.has(method ?? 'GET')) {
    return;
  }

  if (!hasMatchingCsrfToken(headers)) {
    throw new ForbiddenException('Missing or invalid CSRF token');
  }
}

export function setAuthCookies(
  response: AuthCookieResponse,
  accessToken: string,
  csrfToken: string,
  refreshToken?: string,
) {
  const secure = shouldUseSecureCookies();

  response.cookie(accessTokenCookieName, accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: apiCookiePath,
    maxAge: accessTokenLifetimeMs,
  });
  response.cookie(csrfTokenCookieName, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: csrfCookiePath,
    maxAge: accessTokenLifetimeMs,
  });

  if (refreshToken) {
    response.cookie(refreshTokenCookieName, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: refreshTokenCookiePath,
      maxAge: refreshTokenLifetimeMs,
    });
  }
}

export function clearAuthCookies(response: AuthCookieResponse) {
  const secure = shouldUseSecureCookies();

  response.clearCookie(accessTokenCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: apiCookiePath,
  });
  response.clearCookie(csrfTokenCookieName, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: csrfCookiePath,
  });
  response.clearCookie(refreshTokenCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: refreshTokenCookiePath,
  });
}
