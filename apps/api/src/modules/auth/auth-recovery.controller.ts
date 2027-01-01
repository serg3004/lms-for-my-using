import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { assertValidCsrf, resolveAccessToken } from './auth.cookies.js';
import { AuthService } from './auth.service.js';
import { AuthenticatedAccess, PublicAccess } from './roles.js';
import { changePasswordSchema, identityActivationSchema, activationQrSchema, invitationAcceptSchema, passwordResetConfirmSchema, passwordResetRequestSchema } from './auth.schemas.js';
import type { AuthRequest } from './auth-request.js';

/** Passwords, activation and invitations. */
@ApiTags('Auth')
@Controller('auth')
export class AuthRecoveryController {
  constructor(
    private readonly authService: AuthService,
  ) {}

  @Post(['password-reset/request', 'reset-password-request'])
  @PublicAccess()
  requestPasswordReset(@Body() body: unknown) {
    const input = passwordResetRequestSchema.parse(body);
    return this.authService.requestPasswordReset(input);
  }

  @Post(['password-reset/confirm', 'reset-password'])
  @PublicAccess()
  confirmPasswordReset(@Body() body: unknown) {
    const input = passwordResetConfirmSchema.parse(body);
    return this.authService.confirmPasswordReset(input);
  }

  @Post('activate/qr')
  @PublicAccess()
  inspectActivationQr(@Body() body: unknown) {
    return this.authService.inspectActivationQr(activationQrSchema.parse(body));
  }

  @Post('activate')
  @PublicAccess()
  activateByIdentity(@Body() body: unknown) {
    const input = identityActivationSchema.parse(body);
    return this.authService.activateByIdentity(input);
  }

  @Post('invitation/accept')
  @PublicAccess()
  acceptInvitation(@Body() body: unknown) {
    const input = invitationAcceptSchema.parse(body);
    return this.authService.acceptInvitation(input);
  }

  @Post('change-password')
  @AuthenticatedAccess()
  changePassword(@Req() request: AuthRequest, @Body() body: unknown) {
    const accessToken = resolveAccessToken(request.headers);
    assertValidCsrf(request.headers, request.method, accessToken.source);
    const input = changePasswordSchema.parse(body);
    return this.authService.changePassword(accessToken.token, input);
  }

  /** Stage 28.10: for the warning «the password expires soon». */
  @Get('password-expiry')
  @AuthenticatedAccess()
  passwordExpiry(@Req() request: AuthRequest) {
    return this.authService.passwordExpiry(resolveAccessToken(request.headers).token);
  }
}
