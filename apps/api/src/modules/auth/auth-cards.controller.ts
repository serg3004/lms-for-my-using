import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Get, Post, Put, Req, Res } from '@nestjs/common';
import { assertValidCsrf, createCsrfToken, resolveAccessToken, setAuthCookies } from './auth.cookies.js';
import type { AuthCookieResponse } from './auth.cookies.js';
import { AuthService } from './auth.service.js';
import { AuthenticatedAccess, PublicAccess } from './roles.js';
import { badgeLoginSchema, badgePinSchema, qrCodeSchema, qrPollSchema } from './auth.schemas.js';
import type { AuthRequest } from './auth-request.js';

/** Signing in by a QR code or a badge, and the person's own badge. */
@ApiTags('Auth')
@Controller('auth')
export class AuthCardsController {
  constructor(
    private readonly authService: AuthService,
  ) {}

  /** PR 505: a device without a password asks for a sign-in and shows the answer as a QR. */
  @Post('qr/start')
  @PublicAccess()
  qrStart(@Req() request: AuthRequest) {
    const userAgent = request.headers['user-agent'];
    return this.authService.qrStart({ userAgent: typeof userAgent === 'string' ? userAgent : undefined, ip: request.ip });
  }

  /** The device asks whether the phone decided; its secret is in the body, never in a URL. */
  @Post('qr/status')
  @PublicAccess()
  async qrStatus(@Body() body: unknown, @Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const { pollToken } = qrPollSchema.parse(body);
    const userAgent = request.headers['user-agent'];
    const result = await this.authService.qrStatus(pollToken, { userAgent: typeof userAgent === 'string' ? userAgent : undefined, ip: request.ip });
    if (result.status !== 'approved') return { status: result.status };
    const csrfToken = createCsrfToken();
    setAuthCookies(response, result.accessToken, csrfToken, result.refreshToken);
    return { status: result.status, accessToken: result.accessToken, tokenType: result.tokenType, user: result.user, csrfToken };
  }

  @Post('qr/inspect')
  @AuthenticatedAccess()
  qrInspect(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.qrInspect(accessToken.token, qrCodeSchema.parse(body).code);
  }

  @Post('qr/approve')
  @AuthenticatedAccess()
  qrApprove(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.qrDecide(accessToken.token, qrCodeSchema.parse(body).code, 'approved');
  }

  @Post('qr/deny')
  @AuthenticatedAccess()
  qrDeny(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.qrDecide(accessToken.token, qrCodeSchema.parse(body).code, 'denied');
  }

  /** PR 506: a scan of the badge, then the PIN. The answer is "a PIN is needed", a kiosk session, or one refusal for everything else. */
  @Post('badge/login')
  @PublicAccess()
  async badgeLogin(@Body() body: unknown, @Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const { token, pin } = badgeLoginSchema.parse(body);
    const userAgent = request.headers['user-agent'];
    const result = await this.authService.badgeLogin(token, pin, { userAgent: typeof userAgent === 'string' ? userAgent : undefined, ip: request.ip });
    if (result.status !== 'ok') return { status: result.status };
    const csrfToken = createCsrfToken();
    setAuthCookies(response, result.accessToken, csrfToken, result.refreshToken);
    return { status: result.status, accessToken: result.accessToken, tokenType: result.tokenType, user: result.user, csrfToken };
  }

  @Get('me/badge')
  @AuthenticatedAccess()
  ownBadge(@Req() request: AuthRequest) {
    return this.authService.ownBadgeState(resolveAccessToken(request.headers).token);
  }

  @Post('me/badge/lost')
  @AuthenticatedAccess()
  reportBadgeLost(@Req() request: AuthRequest) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.reportOwnBadgeLost(accessToken.token);
  }

  @Put('me/badge/pin')
  @AuthenticatedAccess()
  changeBadgePin(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.changeOwnBadgePin(accessToken.token, badgePinSchema.parse(body).pin);
  }
}
