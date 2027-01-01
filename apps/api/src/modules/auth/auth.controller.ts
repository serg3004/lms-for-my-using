import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Delete, Get, Optional, Param, Patch, Post, Req, Res, UnauthorizedException, UseInterceptors } from '@nestjs/common';
import { assertValidCsrf, clearAuthCookies, createCsrfToken, resolveAccessToken, resolveRefreshToken, setAuthCookies } from './auth.cookies.js';
import type { AuthCookieResponse } from './auth.cookies.js';
import { AuthSessionStore } from './auth.session-store.js';
import { AuthService } from './auth.service.js';
import { RightChangesInterceptor } from './right-changes.interceptor.js';
import { refreshReuse } from '../../common/observability/metrics.js';
import { AuthenticatedAccess, PublicAccess } from './roles.js';
import { clientContext, sessionAnswer } from './session-answer.js';
import { EmployeeLoginInput, LoginInput, employeeLoginSchema, loginSchema, viewAsStartSchema, updatePreferencesSchema, switchOrganizationSchema, twoFactorLoginSchema } from './auth.schemas.js';
import type { AuthRequest } from './auth-request.js';
import { viewAsTokenFrom } from './view-as.js';

/** Signing in with a password, the session and the signed-in person. */
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly sessionStore?: AuthSessionStore,
  ) {}

  @Post('login')
  @PublicAccess()
  async login(@Body() body: unknown, @Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    // PR 501: a body with `employeeNumber` is the sign-in without email.
    const isEmployeeLogin = typeof body === 'object' && body !== null && 'employeeNumber' in body;
    const input: LoginInput | EmployeeLoginInput = isEmployeeLogin ? employeeLoginSchema.parse(body) : loginSchema.parse(body);
    const userAgent = request.headers['user-agent'];
    const result = await this.authService.login(input, { userAgent: typeof userAgent === 'string' ? userAgent : undefined, ip: request.ip });
    // Stage 27.19: with the second step on there is no session yet, only a challenge that the code completes.
    if ('twoFactor' in result) return result;

    return sessionAnswer(result, response);
  }

  @Post('login/2fa')
  @PublicAccess()
  async loginWithCode(@Body() body: unknown, @Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const input = twoFactorLoginSchema.parse(body);
    return sessionAnswer(await this.authService.loginWithCode(input.challengeToken, input.code, clientContext(request)), response);
  }

  @Post('refresh')
  @PublicAccess()
  async refresh(@Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const refreshToken = resolveRefreshToken(request.headers);

    if (!refreshToken || !this.sessionStore) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const session = await this.sessionStore.consumeRefreshSession(refreshToken);

    if (!session) {
      refreshReuse.inc();
      clearAuthCookies(response);
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const result = await this.authService.refreshSession(session.id, session.userId, session.organizationId);
    const csrfToken = createCsrfToken();

    setAuthCookies(response, result.accessToken, csrfToken, result.refreshToken);

    return { accessToken: result.accessToken, csrfToken, tokenType: result.tokenType };
  }

  @Post('logout')
  @AuthenticatedAccess()
  async logout(@Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const accessToken = resolveAccessToken(request.headers);

    assertValidCsrf(request.headers, request.method, accessToken.source);
    clearAuthCookies(response);

    return this.authService.logout(accessToken.token);
  }

  @Post('logout-all')
  @AuthenticatedAccess()
  async logoutAll(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: AuthCookieResponse,
  ) {
    const accessToken = resolveAccessToken(request.headers);

    assertValidCsrf(request.headers, request.method, accessToken.source);
    clearAuthCookies(response);

    let user: Awaited<ReturnType<AuthService['getCurrentUser']>>;
    try {
      user = await this.authService.getCurrentUser(accessToken.token);
    } catch {
      return { accepted: true } as const;
    }
    await this.sessionStore?.revokeAllUserSessions(user.id, user.organizationId);

    return { accepted: true } as const;
  }

  @Get('me/sessions')
  @AuthenticatedAccess()
  listOwnSessions(@Req() request: AuthRequest) {
    return this.authService.listOwnSessions(resolveAccessToken(request.headers).token);
  }

  @Delete('me/sessions/:id')
  @AuthenticatedAccess()
  revokeOwnSession(@Req() request: AuthRequest, @Param('id') sessionId: string) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.revokeOwnSession(accessToken.token, sessionId);
  }

  @Get('me')
  @AuthenticatedAccess()
  @UseInterceptors(RightChangesInterceptor)
  getCurrentUser(@Req() request: AuthRequest) {
    const accessToken = resolveAccessToken(request.headers);

    return this.authService.getCurrentUser(accessToken.token, viewAsTokenFrom(request.headers));
  }

  /** Stage 27.7: an administrator asks for a view-only look at one colleague's screens; the answer carries a short-lived token. */
  @Post('view-as/start')
  @AuthenticatedAccess()
  startViewAs(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.startViewAs(accessToken.token, viewAsStartSchema.parse(body).userId);
  }

  @Post('view-as/end')
  @AuthenticatedAccess()
  endViewAs(@Req() request: AuthRequest) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.endViewAs(accessToken.token, viewAsTokenFrom(request.headers));
  }

  /** Stage 27.21: the account owner moves into another space of the account; the answer is a new session there, like a sign-in. */
  @Post('switch-organization')
  @AuthenticatedAccess()
  async switchOrganization(@Req() request: AuthRequest, @Body() body: unknown, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    const user = await this.authService.getCurrentUser(accessToken.token);
    const result = await this.authService.switchOrganization(user, switchOrganizationSchema.parse(body).organizationId, clientContext(request));
    return sessionAnswer(result, response);
  }

  @Patch('me/preferences')
  @AuthenticatedAccess()
  async updatePreferences(@Req() request: AuthRequest, @Body() body: unknown) {
    // The route is self-authenticated like the others here: the person is read from the token, never from a view-as token.
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    const user = await this.authService.getCurrentUser(accessToken.token);
    return this.authService.updatePreferences(user.id, user.organizationId, updatePreferencesSchema.parse(body));
  }
}
