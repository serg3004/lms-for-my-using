import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { PublicAccess, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, validateUploadFile } from '../upload/public.js';
import {
  CreateOrganizationInput,
  RegisterOrganizationInput,
  OrganizationFeaturesInput,
  LoginProtectionInput,
  loginProtectionSchema,
  qrLoginPolicySchema,
  badgePolicySchema,
  voicePolicySchema,
  PasswordPolicyInput,
  passwordPolicySchema,
  securityPolicySchema,
  organizationFeaturesSchema,
  ThemeSettingsInput,
  createOrganizationSchema,
  registerOrganizationSchema,
  startBackgroundDimSchema,
  startBackgroundPageSchema,
  themeSettingsSchema,
} from './organizations.schemas.js';
import { OrganizationsService } from './organizations.service.js';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(...rolePolicies.organizationsRead)
  listOrganizations(@Req() request: AuthenticatedRequest) {
    return this.organizationsService.listOrganizations(request.currentUser!.organizationId);
  }

  /** Before `:id`: no sign-in, so the sign-in page can show the organization's own background. Gives only picture addresses and dimming. */
  @Get('start-pages')
  @PublicAccess()
  getPublicStartPages(@Query('organization') organization: unknown) {
    if (typeof organization !== 'string' || organization.length === 0 || organization.length > 100) throw new BadRequestException('organization is required');
    return this.organizationsService.getPublicStartPages(organization);
  }

  @Get(':id')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.organizationsRead)
  @OrganizationScope('param', 'id')
  getOrganization(@Param('id') organizationId: string) {
    return this.organizationsService.getOrganization(organizationId);
  }

  @Post('register')
  @PublicAccess()
  registerOrganization(@Body() body: unknown) {
    const input: RegisterOrganizationInput = registerOrganizationSchema.parse(body);

    return this.organizationsService.registerOrganization(input);
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(...rolePolicies.organizationsCreate)
  createOrganization(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: CreateOrganizationInput = createOrganizationSchema.parse(body);

    return this.organizationsService.createOrganization(input, request.currentUser!);
  }

  @Get(':id/theme')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsRead)
  @OrganizationScope('param', 'id')
  getThemeSettings(@Param('id') organizationId: string) {
    return this.organizationsService.getThemeSettings(organizationId);
  }

  @Patch(':id/theme')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsWrite)
  @OrganizationScope('param', 'id')
  updateThemeSettings(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: ThemeSettingsInput = themeSettingsSchema.parse(body);

    return this.organizationsService.updateThemeSettings(organizationId, input, request.currentUser?.id ?? null);
  }

  @Delete(':id/theme')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsWrite)
  @OrganizationScope('param', 'id')
  resetThemeSettings(@Param('id') organizationId: string, @Req() request: AuthenticatedRequest) {
    return this.organizationsService.resetThemeSettings(organizationId, request.currentUser?.id ?? null);
  }

  @Get(':id/features')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.organizationFeaturesRead)
  @OrganizationScope('param', 'id')
  getFeatures(@Param('id') organizationId: string) {
    return this.organizationsService.getFeatures(organizationId);
  }

  @Patch(':id/features')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.organizationFeaturesWrite)
  @OrganizationScope('param', 'id')
  updateFeatures(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: OrganizationFeaturesInput = organizationFeaturesSchema.parse(body);

    return this.organizationsService.updateFeatures(organizationId, input, request.currentUser?.id ?? null);
  }

  @Get(':id/password-policy')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.passwordPolicyRead)
  @OrganizationScope('param', 'id')
  getPasswordPolicy(@Param('id') organizationId: string) {
    return this.organizationsService.getPasswordPolicy(organizationId);
  }

  @Patch(':id/password-policy')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.passwordPolicyWrite)
  @OrganizationScope('param', 'id')
  updatePasswordPolicy(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: PasswordPolicyInput = passwordPolicySchema.parse(body);

    return this.organizationsService.updatePasswordPolicy(organizationId, input, request.currentUser?.id ?? null);
  }

  @Get(':id/security-policy')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.securityPolicyRead)
  @OrganizationScope('param', 'id')
  getSecurityPolicy(@Param('id') organizationId: string) {
    return this.organizationsService.getSecurityPolicy(organizationId);
  }

  @Patch(':id/security-policy')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.securityPolicyWrite)
  @OrganizationScope('param', 'id')
  updateSecurityPolicy(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = securityPolicySchema.parse(body);

    return this.organizationsService.updateSecurityPolicy(organizationId, input, request.currentUser?.id ?? null, request.ip);
  }

  @Get(':id/login-events')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.loginProtection)
  @OrganizationScope('param', 'id')
  listLoginEvents(@Param('id') organizationId: string, @Query() query: { outcome?: string; limit?: string }) {
    const limit = Number.parseInt(query.limit ?? '', 10);
    return this.organizationsService.listLoginEvents(organizationId, { outcome: query.outcome, limit: Number.isFinite(limit) ? limit : undefined });
  }

  @Post(':id/sessions/revoke-all')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.loginProtection)
  @OrganizationScope('param', 'id')
  revokeAllSessions(@Param('id') organizationId: string, @Req() request: AuthenticatedRequest) {
    return this.organizationsService.revokeAllSessions(organizationId, request.currentUser!.id);
  }

  @Get(':id/login-protection')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.loginProtection)
  @OrganizationScope('param', 'id')
  getLoginProtection(@Param('id') organizationId: string) {
    return this.organizationsService.getLoginProtection(organizationId);
  }

  @Patch(':id/login-protection')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.loginProtection)
  @OrganizationScope('param', 'id')
  updateLoginProtection(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: LoginProtectionInput = loginProtectionSchema.parse(body);

    return this.organizationsService.updateLoginProtection(organizationId, input, request.currentUser?.id ?? null);
  }

  @Get(':id/qr-login')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.qrLoginPolicy)
  @OrganizationScope('param', 'id')
  getQrLoginPolicy(@Param('id') organizationId: string) {
    return this.organizationsService.getQrLoginPolicy(organizationId);
  }

  @Patch(':id/qr-login')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.qrLoginPolicy)
  @OrganizationScope('param', 'id')
  updateQrLoginPolicy(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.organizationsService.updateQrLoginPolicy(organizationId, qrLoginPolicySchema.parse(body), request.currentUser?.id ?? null);
  }

  @Get(':id/badge')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.badgePolicy)
  @OrganizationScope('param', 'id')
  getBadgePolicy(@Param('id') organizationId: string) {
    return this.organizationsService.getBadgePolicy(organizationId);
  }

  @Patch(':id/badge')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.badgePolicy)
  @OrganizationScope('param', 'id')
  updateBadgePolicy(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.organizationsService.updateBadgePolicy(organizationId, badgePolicySchema.parse(body), request.currentUser?.id ?? null);
  }

  @Get(':id/voice')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.voicePolicy)
  @OrganizationScope('param', 'id')
  getVoicePolicy(@Param('id') organizationId: string) {
    return this.organizationsService.getVoicePolicy(organizationId);
  }

  @Patch(':id/voice')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.voicePolicy)
  @OrganizationScope('param', 'id')
  updateVoicePolicy(@Param('id') organizationId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.organizationsService.updateVoicePolicy(organizationId, voicePolicySchema.parse(body), request.currentUser?.id ?? null);
  }

  @Post(':id/start-backgrounds/:page')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsWrite)
  @OrganizationScope('param', 'id')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }))
  async uploadStartBackground(@Param('id') organizationId: string, @Param('page') page: string, @UploadedFile() file: Express.Multer.File | undefined) {
    const target = startBackgroundPageSchema.parse(page);
    if (!file) throw new BadRequestException('No file provided');
    if (!LOGO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(`File type "${file.mimetype}" is not allowed for a background`);
    }
    validateUploadFile(file);

    return this.organizationsService.uploadStartBackground(organizationId, target, file);
  }

  @Delete(':id/start-backgrounds/:page')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsWrite)
  @OrganizationScope('param', 'id')
  removeStartBackground(@Param('id') organizationId: string, @Param('page') page: string) {
    return this.organizationsService.removeStartBackground(organizationId, startBackgroundPageSchema.parse(page));
  }

  @Patch(':id/start-backgrounds')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsWrite)
  @OrganizationScope('param', 'id')
  updateStartBackgroundDim(@Param('id') organizationId: string, @Body() body: unknown) {
    return this.organizationsService.updateStartBackgroundDim(organizationId, startBackgroundDimSchema.parse(body).dim);
  }

  @Post(':id/logo')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.themeSettingsWrite)
  @OrganizationScope('param', 'id')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }))
  async uploadLogo(@Param('id') organizationId: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('No file provided');
    if (!LOGO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(`File type "${file.mimetype}" is not allowed for a logo`);
    }
    validateUploadFile(file);

    return this.organizationsService.uploadLogo(organizationId, file);
  }
}

const LOGO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
