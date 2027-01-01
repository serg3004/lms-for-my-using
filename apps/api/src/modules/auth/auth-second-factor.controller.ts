import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { assertValidCsrf, resolveAccessToken } from './auth.cookies.js';
import type { AuthCookieResponse } from './auth.cookies.js';
import { AuthService } from './auth.service.js';
import { AuthenticatedAccess, PublicAccess } from './roles.js';
import { clientContext, sessionAnswer } from './session-answer.js';
import { twoFactorChallengeSchema, twoFactorCodeSchema, twoFactorLoginSchema, twoFactorPasswordSchema } from './auth.schemas.js';
import type { AuthRequest } from './auth-request.js';

/** The second sign-in factor. */
@ApiTags('Auth')
@Controller('auth')
export class AuthSecondFactorController {
  constructor(
    private readonly authService: AuthService,
  ) {}

  @Post('login/2fa/setup')
  @PublicAccess()
  twoFactorSetupStart(@Body() body: unknown) {
    return this.authService.twoFactorSetupStart(twoFactorChallengeSchema.parse(body).challengeToken);
  }

  @Post('login/2fa/confirm')
  @PublicAccess()
  async twoFactorSetupFinish(@Body() body: unknown, @Req() request: AuthRequest, @Res({ passthrough: true }) response: AuthCookieResponse) {
    const input = twoFactorLoginSchema.parse(body);
    const result = await this.authService.twoFactorSetupFinish(input.challengeToken, input.code, clientContext(request));
    return { ...sessionAnswer(result, response), recoveryCodes: result.recoveryCodes };
  }

  @Get('me/two-factor')
  @AuthenticatedAccess()
  twoFactorStatus(@Req() request: AuthRequest) {
    return this.authService.twoFactorStatus(resolveAccessToken(request.headers).token);
  }

  @Post('me/two-factor/setup')
  @AuthenticatedAccess()
  twoFactorEnrollStart(@Req() request: AuthRequest) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.twoFactorEnrollStart(accessToken.token);
  }

  @Post('me/two-factor/confirm')
  @AuthenticatedAccess()
  twoFactorEnrollFinish(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.twoFactorEnrollFinish(accessToken.token, twoFactorCodeSchema.parse(body).code);
  }

  @Post('me/two-factor/disable')
  @AuthenticatedAccess()
  twoFactorDisable(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.twoFactorDisable(accessToken.token, twoFactorPasswordSchema.parse(body).password);
  }

  @Post('me/two-factor/recovery-codes')
  @AuthenticatedAccess()
  twoFactorNewRecoveryCodes(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    return this.authService.twoFactorNewRecoveryCodes(accessToken.token, twoFactorPasswordSchema.parse(body).password);
  }
}
