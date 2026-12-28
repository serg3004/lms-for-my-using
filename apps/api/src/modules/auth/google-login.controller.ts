import { Body, Controller, Get, Post, Query, Req, Res } from '@nestjs/common';

import type { AuthCookieResponse } from './auth.cookies.js';
import { googleLoginSchema } from './auth.schemas.js';
import { GoogleSignInService } from './google-sign-in.service.js';
import { PublicAccess } from './roles.js';
import { clientContext, sessionAnswer } from './session-answer.js';

/** Stage 28.10: «Sign in with Google» on the sign-in page. */
@Controller('auth/google')
export class GoogleLoginController {
  constructor(private readonly google: GoogleSignInService) {}

  /** What the sign-in page needs to show the button. */
  @Get()
  @PublicAccess()
  googleClient(@Query('organization') organization: unknown) {
    return this.google.client(typeof organization === 'string' ? organization.slice(0, 200) : '');
  }

  @Post('login')
  @PublicAccess()
  async googleLogin(@Body() body: unknown, @Req() request: Parameters<typeof clientContext>[0], @Res({ passthrough: true }) response: AuthCookieResponse) {
    const result = await this.google.login(googleLoginSchema.parse(body), clientContext(request));
    if ('twoFactor' in result) return result;
    return sessionAnswer(result, response);
  }
}
