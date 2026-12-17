import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';

import {
  accessTokenCookieName,
  csrfHeaderName,
  csrfTokenCookieName,
} from './auth.cookies';
import { AuthGuard } from './auth.guard';
import type { AuthenticatedRequest } from './auth.guard';
import { AuthService } from './auth.service';

const currentUser = {
  id: '22222222-2222-2222-2222-222222222222',
  organizationId: '11111111-1111-1111-1111-111111111111',
  email: 'user@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  middleName: null,
  position: 'Instructor',
  shift: 'Day',
  phone: null,
  status: 'active',
  locale: 'ru',
  timezone: 'Asia/Almaty',
} as const;

function createContext(request: AuthenticatedRequest) {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

function createAuthService(tokens: string[] = []) {
  return {
    getCurrentUser: async (token: string) => {
      tokens.push(token);

      return currentUser;
    },
  } as unknown as AuthService;
}

describe('AuthGuard', () => {
  it('attaches current user for a valid bearer token', async () => {
    const tokens: string[] = [];
    const authService = createAuthService(tokens);
    const request: AuthenticatedRequest = {
      headers: { authorization: 'Bearer token' },
      method: 'GET',
    };

    const result = await new AuthGuard(authService).canActivate(createContext(request));

    expect(result).toBe(true);
    expect(tokens).toEqual(['token']);
    expect(request.currentUser).toBe(currentUser);
  });

  it('uses the first authorization header when multiple values are provided', async () => {
    const tokens: string[] = [];
    const authService = createAuthService(tokens);
    const request: AuthenticatedRequest = {
      headers: { authorization: ['Bearer first-token', 'Bearer second-token'] },
      method: 'GET',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).resolves.toBe(true);

    expect(tokens).toEqual(['first-token']);
    expect(request.currentUser).toBe(currentUser);
  });

  it('trims bearer tokens before validation', async () => {
    const tokens: string[] = [];
    const authService = createAuthService(tokens);
    const request: AuthenticatedRequest = {
      headers: { authorization: 'Bearer   padded-token   ' },
      method: 'GET',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).resolves.toBe(true);

    expect(tokens).toEqual(['padded-token']);
  });

  it('uses access token cookie for safe requests', async () => {
    const tokens: string[] = [];
    const authService = createAuthService(tokens);
    const request: AuthenticatedRequest = {
      headers: { cookie: `${accessTokenCookieName}=cookie-token` },
      method: 'GET',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).resolves.toBe(true);

    expect(tokens).toEqual(['cookie-token']);
    expect(request.currentUser).toBe(currentUser);
  });

  it('rejects unsafe cookie-auth requests without csrf token', async () => {
    const authService = createAuthService();
    const request: AuthenticatedRequest = {
      headers: { cookie: `${accessTokenCookieName}=cookie-token` },
      method: 'POST',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('accepts unsafe cookie-auth requests with matching csrf token', async () => {
    const tokens: string[] = [];
    const authService = createAuthService(tokens);
    const csrfToken = 'csrf-token';
    const request: AuthenticatedRequest = {
      headers: {
        cookie: `${accessTokenCookieName}=cookie-token; ${csrfTokenCookieName}=${csrfToken}`,
        [csrfHeaderName]: csrfToken,
      },
      method: 'POST',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).resolves.toBe(true);

    expect(tokens).toEqual(['cookie-token']);
  });

  it('rejects unsafe cookie-auth requests with mismatched csrf token', async () => {
    const authService = createAuthService();
    const request: AuthenticatedRequest = {
      headers: {
        cookie: `${accessTokenCookieName}=cookie-token; ${csrfTokenCookieName}=correct-csrf-token`,
        [csrfHeaderName]: 'tampered-csrf-tok',
      },
      method: 'POST',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it.each([
    ['missing authorization header', undefined],
    ['empty authorization header', ''],
    ['bearer without token', 'Bearer '],
    ['wrong authorization scheme', 'Basic token'],
    ['lowercase bearer scheme', 'bearer token'],
  ])('rejects %s', async (_label, authorization) => {
    const tokens: string[] = [];
    const authService = createAuthService(tokens);
    const request: AuthenticatedRequest = {
      headers: { authorization },
      method: 'GET',
    };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(tokens).toEqual([]);
  });
});

describe('AuthGuard with a temporary password (PR 489)', () => {
  it('closes the API for a user who must still choose their own password', async () => {
    const authService = { getCurrentUser: async () => ({ ...currentUser, mustChangePassword: true }) } as unknown as AuthService;
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'GET' };

    await expect(new AuthGuard(authService).canActivate(createContext(request))).rejects.toMatchObject({
      response: { error: { code: 'PASSWORD_CHANGE_REQUIRED' } },
    });
  });
});

describe('AuthGuard with a kiosk session (PR 506)', () => {
  const kioskService = { getCurrentUser: async () => ({ ...currentUser, kiosk: true }) } as unknown as AuthService;

  it('closes every route outside the allowed list, also when only `url` is set', async () => {
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'GET', url: '/api/v1/users?page=1' };

    await expect(new AuthGuard(kioskService).canActivate(createContext(request))).rejects.toMatchObject({
      response: { error: { details: [{ code: 'KIOSK_SESSION_RESTRICTED' }] } },
    });
  });

  it('closes a request without any path', async () => {
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'GET' };

    await expect(new AuthGuard(kioskService).canActivate(createContext(request))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets an allowed route through', async () => {
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'GET', originalUrl: '/api/v1/learner-dashboard?x=1' };

    await expect(new AuthGuard(kioskService).canActivate(createContext(request))).resolves.toBe(true);
  });
});

describe('AuthGuard with an outside inspector (PR 507)', () => {
  const inspectorService = { getCurrentUser: async () => ({ ...currentUser, inspector: { visible: ['clearance'], accessUntil: '2030-01-01T00:00:00.000Z' } }) } as unknown as AuthService;

  it('closes every route except the employee card', async () => {
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'GET', originalUrl: '/api/v1/assignments' };

    await expect(new AuthGuard(inspectorService).canActivate(createContext(request))).rejects.toMatchObject({
      response: { error: { details: [{ code: 'INSPECTOR_SESSION_RESTRICTED' }] } },
    });
  });

  it('closes a request without any path', async () => {
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'POST' };

    await expect(new AuthGuard(inspectorService).canActivate(createContext(request))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('opens the card', async () => {
    const request: AuthenticatedRequest = { headers: { authorization: 'Bearer token' }, method: 'POST', url: '/api/v1/employee-card/open' };

    await expect(new AuthGuard(inspectorService).canActivate(createContext(request))).resolves.toBe(true);
  });

  it('passes the view-as header on and lets a view-only session read but not write', async () => {
    const seen: Array<string | undefined> = [];
    const authService = {
      getCurrentUser: async (_token: string, viewAs?: string) => {
        seen.push(viewAs);
        return { ...currentUser, viewAs: { actorId: 'a', actorName: 'Admin' } };
      },
    } as unknown as AuthService;

    const read: AuthenticatedRequest = { headers: { authorization: 'Bearer token', 'x-view-as': 'view-token' }, method: 'GET' };
    await expect(new AuthGuard(authService).canActivate(createContext(read))).resolves.toBe(true);
    expect(seen).toEqual(['view-token']);

    const write: AuthenticatedRequest = {
      headers: { authorization: 'Bearer token', 'x-view-as': 'view-token', 'x-csrf-token': 'x' },
      method: 'POST',
    };
    await expect(new AuthGuard(authService).canActivate(createContext(write))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
