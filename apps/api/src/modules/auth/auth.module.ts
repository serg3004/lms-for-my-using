import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';

import { AuthCardsController } from './auth-cards.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthRecoveryController } from './auth-recovery.controller.js';
import { AuthSecondFactorController } from './auth-second-factor.controller.js';
import { ConfirmationController } from './confirmation.controller.js';
import { ConfirmationService } from './confirmation.service.js';
import { GoogleLoginController } from './google-login.controller.js';
import { GoogleSettingsController } from './google-settings.controller.js';
import { GoogleSignInService } from './google-sign-in.service.js';
import { AuthGuard } from './auth.guard.js';
import { AuthSessionStore } from './auth.session-store.js';
import { OrganizationScopeGuard } from './organization-scope.guard.js';
import { RolesGuard } from './roles.guard.js';
import { EffectivePermissionsLookup } from './effective-permissions.loader.js';
import { AuthService } from './auth.service.js';
import { PasswordResetDelivery } from './password-reset.js';
import { KioskFinishInterceptor } from './kiosk-finish.interceptor.js';

@Module({
  controllers: [AuthController, AuthSecondFactorController, AuthCardsController, AuthRecoveryController, ConfirmationController, GoogleLoginController, GoogleSettingsController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: KioskFinishInterceptor }, AuthGuard, AuthService, AuthSessionStore, ConfirmationService, GoogleSignInService, OrganizationScopeGuard, PasswordResetDelivery, Reflector, RolesGuard, EffectivePermissionsLookup],
  exports: [AuthGuard, AuthService, AuthSessionStore, OrganizationScopeGuard, RolesGuard, EffectivePermissionsLookup],
})
export class AuthModule {}
