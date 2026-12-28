import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, type AuthenticatedRequest } from './auth.guard.js';
import { googleSettingsSchema } from './auth.schemas.js';
import { GoogleSignInService } from './google-sign-in.service.js';
import { Roles } from './roles.js';
import { RolesGuard } from './roles.guard.js';

/** Stage 28.10: the administrator turns «Sign in with Google» on by entering the organization's client ID. */
@Controller('auth/google/settings')
@UseGuards(AuthGuard, RolesGuard)
export class GoogleSettingsController {
  constructor(private readonly google: GoogleSignInService) {}

  @Get()
  @Roles('admin')
  get(@Req() request: AuthenticatedRequest) {
    return this.google.settings(request.currentUser!.organizationId);
  }

  @Put()
  @Roles('admin')
  save(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.google.saveSettings(request.currentUser!.organizationId, request.currentUser!.id, googleSettingsSchema.parse(body).clientId);
  }
}
