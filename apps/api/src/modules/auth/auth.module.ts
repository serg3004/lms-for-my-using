import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';

import { AuthController } from './auth.controller.js';
import { GoogleSettingsController } from './google-settings.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthSessionStore } from './auth.session-store.js';
import { OrganizationScopeGuard } from './organization-scope.guard.js';
import { RolesGuard } from './roles.guard.js';
import { EffectivePermissionsLookup } from './effective-permissions.loader.js';
import { AuthService } from './auth.service.js';
import { PasswordResetDelivery } from './password-reset.js';
import { KioskFinishInterceptor } from './kiosk-finish.interceptor.js';

@Module({
  controllers: [AuthController, GoogleSettingsController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: KioskFinishInterceptor }, AuthGuard, AuthService, AuthSessionStore, OrganizationScopeGuard, PasswordResetDelivery, Reflector, RolesGuard, EffectivePermissionsLookup],
  exports: [AuthGuard, AuthService, AuthSessionStore, OrganizationScopeGuard, RolesGuard, EffectivePermissionsLookup],
})
export class AuthModule {}
