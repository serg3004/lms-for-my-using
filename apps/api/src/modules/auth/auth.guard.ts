import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

import { AuthHeaders, assertValidCsrf, resolveAccessToken } from './auth.cookies.js';
import { CurrentUser } from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import { isInspectorRoute, inspectorRestrictedBody } from './inspector-routes.js';
import { isKioskRoute, kioskRestrictedBody } from './kiosk-routes.js';
import { asPortalUser } from './portal.js';
import { isViewAsReadMethod, viewAsReadOnlyBody, viewAsTokenFrom } from './view-as.js';

export type AuthenticatedRequest = {
  body?: Record<string, unknown>;
  headers: AuthHeaders;
  method?: string;
  ip?: string | undefined;
  originalUrl?: string;
  url?: string;
  params?: Record<string, string | undefined>;
  currentUser?: CurrentUser;
};

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const accessToken = resolveAccessToken(request.headers);

    assertValidCsrf(request.headers, request.method, accessToken.source);
    request.currentUser = asPortalUser(await this.authService.getCurrentUser(accessToken.token, viewAsTokenFrom(request.headers)), request.headers);

    // Stage 27.7: an administrator looking at a colleague's screens (view only) reads, and nothing else.
    if (request.currentUser.viewAs && !isViewAsReadMethod(request.method)) {
      throw new ForbiddenException(viewAsReadOnlyBody());
    }

    // PR 506: a kiosk session (opened by a badge) reaches only the person's own assigned work; everything else is closed here.
    const path = (request.originalUrl ?? request.url ?? '').split('?')[0];
    if (request.currentUser.kiosk) {
      if (!isKioskRoute(request.method, path)) {
        throw new ForbiddenException(kioskRestrictedBody());
      }
    }

    // PR 507: an outside inspector reaches only the employee card.
    if (request.currentUser.inspector && !isInspectorRoute(request.method, path)) {
      throw new ForbiddenException(inspectorRestrictedBody());
    }

    // PR 489: a temporary password opens only the change-password screen (`/auth/*` handlers do not pass through this guard).
    if (request.currentUser.mustChangePassword) {
      throw new ForbiddenException({ error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'Set your own password to continue' } });
    }

    return true;
  }
}
