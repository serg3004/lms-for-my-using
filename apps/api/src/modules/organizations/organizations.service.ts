import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { codedError } from '../../common/coded-error.js';
import { ipAllowed, normalizeIp } from '../../common/ip-allowlist.js';
import { cleanIpRules, cleanTwoFactorRoles, invalidIpRules, loadSecurityPolicy, type SecurityPolicy } from '../../common/security-policy.js';
import { loadLoginProtection, type LoginProtection } from '../../common/login-protection.js';
import { loadBadgePolicy, type BadgePolicy } from '../../common/badge.js';
import { loadVoicePolicy, type VoicePolicy } from '../../common/voice-policy.js';
import { loadQrLoginPolicy, type QrLoginPolicy } from '../../common/qr-login.js';
import { assertPasswordPolicy, defaultPasswordPolicy } from '../../common/password-policy.js';
import { hashPassword, type CurrentUser } from '../auth/public.js';
import { UploadService } from '../upload/public.js';
import { assertRegistrationOpen, ownerOrigin } from './new-organization.js';
import type { StartBackgroundPage } from './organizations.schemas.js';
import { BadgePolicyInput, CreateOrganizationInput, LoginProtectionInput, OrganizationFeaturesInput, PasswordPolicyInput, QrLoginPolicyInput, RegisterOrganizationInput, SecurityPolicyInput, ThemeSettingsInput, VoicePolicyInput } from './organizations.schemas.js';

type StoredBackground = { objectKey: string; mimeType: string };
type StoredStartBackgrounds = Partial<Record<StartBackgroundPage, StoredBackground>> & { dim?: number };
/** Reads and replaces one page by fixed property names only, never by a name that arrives with the request. */
function pickBackground(current: StoredStartBackgrounds, page: StartBackgroundPage): StoredBackground | undefined {
  switch (page) {
    case 'all': return current.all;
    case 'login': return current.login;
    case 'activate': return current.activate;
    case 'badge': return current.badge;
  }
}

function replaceBackground(current: StoredStartBackgrounds, page: StartBackgroundPage, value: StoredBackground | undefined): StoredStartBackgrounds {
  const keep = (key: StartBackgroundPage) => (page === key ? value : current[key]);
  const next: StoredStartBackgrounds = {};
  const all = keep('all');
  const login = keep('login');
  const activate = keep('activate');
  const badge = keep('badge');
  if (all) next.all = all;
  if (login) next.login = login;
  if (activate) next.activate = activate;
  if (badge) next.badge = badge;
  if (current.dim !== undefined) next.dim = current.dim;
  return next;
}

type StoredThemeSettings = Partial<ThemeSettingsInput> & { logoObjectKey?: string; logoMimeType?: string; startBackgrounds?: StoredStartBackgrounds };

const DEFAULT_BACKGROUND_DIM = 45;
const START_PAGES = ['login', 'activate', 'badge'] as const;

const organizationSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  plan: true,
  createdAt: true,
  updatedAt: true,
} as const;

const firstAdminSelect = {
  id: true,
  organizationId: true,
  email: true,
  firstName: true,
  lastName: true,
  middleName: true,
  position: true,
  shift: true,
  phone: true,
  status: true,
  locale: true,
  timezone: true,
  createdAt: true,
  updatedAt: true,
} as const;

const passwordPolicySelect = {
  passwordMinLength: true,
  passwordHistoryCount: true,
  passwordRequireUpper: true,
  passwordRequireLower: true,
  passwordRequireDigit: true,
  passwordRequireSpecial: true,
  passwordForbidCommon: true,
  passwordForbidPersonal: true,
  passwordMaxAgeDays: true,
} as const;

function passwordPolicyView(organization: { passwordMinLength: number; passwordHistoryCount: number; passwordRequireUpper: boolean; passwordRequireLower: boolean; passwordRequireDigit: boolean; passwordRequireSpecial: boolean; passwordForbidCommon: boolean; passwordForbidPersonal: boolean; passwordMaxAgeDays: number }) {
  return {
    minLength: organization.passwordMinLength,
    historyCount: organization.passwordHistoryCount,
    requireUpper: organization.passwordRequireUpper,
    requireLower: organization.passwordRequireLower,
    requireDigit: organization.passwordRequireDigit,
    requireSpecial: organization.passwordRequireSpecial,
    forbidCommon: organization.passwordForbidCommon,
    forbidPersonal: organization.passwordForbidPersonal,
    maxAgeDays: organization.passwordMaxAgeDays,
  };
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async listOrganizations(organizationId: string) {
    return this.prisma.organization.findMany({
      where: {
        id: organizationId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 1,
      select: organizationSelect,
    });
  }

  async getOrganization(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: {
        id: organizationId,
        deletedAt: null,
      },
      select: organizationSelect,
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization;
  }

  async createOrganization(input: CreateOrganizationInput, actor: CurrentUser) {
    const origin = await ownerOrigin(this.prisma, actor);
    await this.ensureOrganizationSlugIsAvailable(input.slug);

    return this.prisma.organization.create({ data: { ...input, ...origin }, select: organizationSelect });
  }

  async registerOrganization(input: RegisterOrganizationInput) {
    assertRegistrationOpen();
    await this.ensureOrganizationSlugIsAvailable(input.organization.slug);
    await this.ensureAdminEmailIsAvailable(input.admin.email);

    const { password, ...adminData } = input.admin;
    // A new organization starts with the default policy.
    assertPasswordPolicy(password, defaultPasswordPolicy, input.admin);
    const passwordHash = await hashPassword(password);

    const [organization, admin] = await this.prisma.$transaction(async (transaction) => {
      // Stage 27.21: every new organization is the first space of its own account, and its first administrator is the account owner.
      const account = await transaction.account.create({ data: { name: input.organization.name }, select: { id: true } });
      const identity = await transaction.accountIdentity.create({ data: { accountId: account.id, isOwner: true }, select: { id: true } });
      const organization = await transaction.organization.create({
        data: { ...input.organization, accountId: account.id },
        select: organizationSelect,
      });

      const admin = await transaction.user.create({
        data: {
          ...adminData,
          organizationId: organization.id,
          passwordHash,
          accountIdentityId: identity.id,
        },
        select: firstAdminSelect,
      });

      await transaction.membership.create({
        data: {
          organizationId: organization.id,
          userId: admin.id,
          role: 'admin',
        },
        select: { id: true },
      });

      return [organization, admin] as const;
    });

    return {
      organization,
      admin,
    };
  }

  async getFeatures(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId },
      select: { longreadEnabled: true, customRolesEnabled: true, telegramDeliveryEnabled: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');

    return { longreadEnabled: organization.longreadEnabled, customRolesEnabled: organization.customRolesEnabled, telegramDeliveryEnabled: organization.telegramDeliveryEnabled };
  }

  async updateFeatures(organizationId: string, input: OrganizationFeaturesInput, actorId: string | null = null) {
    const existing = await this.getFeatures(organizationId);
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        longreadEnabled: input.longreadEnabled,
        ...(input.customRolesEnabled === undefined ? {} : { customRolesEnabled: input.customRolesEnabled }),
        ...(input.telegramDeliveryEnabled === undefined ? {} : { telegramDeliveryEnabled: input.telegramDeliveryEnabled }),
      },
      select: { longreadEnabled: true, customRolesEnabled: true, telegramDeliveryEnabled: true },
    });

    if (existing.longreadEnabled !== updated.longreadEnabled) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.features_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Longread lessons ${updated.longreadEnabled ? 'enabled' : 'disabled'}`,
        metadata: { longreadEnabled: updated.longreadEnabled },
      });
    }
    if (existing.customRolesEnabled !== updated.customRolesEnabled) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.features_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Custom roles ${updated.customRolesEnabled ? 'enabled' : 'disabled'}`,
        metadata: { customRolesEnabled: updated.customRolesEnabled },
      });
    }

    if (existing.telegramDeliveryEnabled !== updated.telegramDeliveryEnabled) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.features_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Telegram delivery ${updated.telegramDeliveryEnabled ? 'enabled' : 'disabled'}`,
        metadata: { telegramDeliveryEnabled: updated.telegramDeliveryEnabled },
      });
    }

    return { longreadEnabled: updated.longreadEnabled, customRolesEnabled: updated.customRolesEnabled, telegramDeliveryEnabled: updated.telegramDeliveryEnabled };
  }

  async getPasswordPolicy(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId },
      select: passwordPolicySelect,
    });
    if (!organization) throw new NotFoundException('Organization not found');

    return passwordPolicyView(organization);
  }

  /** Stricter or looser, the new policy applies to passwords set from now on; existing passwords are not touched. */
  async updatePasswordPolicy(organizationId: string, input: PasswordPolicyInput, actorId: string | null = null) {
    const existing = await this.getPasswordPolicy(organizationId);
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        passwordMinLength: input.minLength,
        passwordHistoryCount: input.historyCount,
        ...(input.requireUpper === undefined ? {} : { passwordRequireUpper: input.requireUpper }),
        ...(input.requireLower === undefined ? {} : { passwordRequireLower: input.requireLower }),
        ...(input.requireDigit === undefined ? {} : { passwordRequireDigit: input.requireDigit }),
        ...(input.requireSpecial === undefined ? {} : { passwordRequireSpecial: input.requireSpecial }),
        ...(input.forbidCommon === undefined ? {} : { passwordForbidCommon: input.forbidCommon }),
        ...(input.forbidPersonal === undefined ? {} : { passwordForbidPersonal: input.forbidPersonal }),
        ...(input.maxAgeDays === undefined ? {} : { passwordMaxAgeDays: input.maxAgeDays }),
      },
      select: passwordPolicySelect,
    });
    const policy = passwordPolicyView(updated);

    if (JSON.stringify(existing) !== JSON.stringify(policy)) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.password_policy_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Password policy: minimum length ${policy.minLength}, remembered passwords ${policy.historyCount}, valid for ${policy.maxAgeDays} days`,
        metadata: { before: existing, after: policy },
      });
    }
    return policy;
  }

  async getSecurityPolicy(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({ where: { id: organizationId }, select: { id: true } });
    if (!organization) throw new NotFoundException('Organization not found');
    return loadSecurityPolicy(this.prisma, organizationId);
  }

  /**
   * Stage 27.19: the administrator who saves the allowed addresses must still be able to sign in afterwards, so a list that does
   * not contain the address of this very request is refused.
   */
  async updateSecurityPolicy(organizationId: string, input: SecurityPolicyInput, actorId: string | null = null, actorIp: string | undefined = undefined) {
    const existing = await this.getSecurityPolicy(organizationId);
    const ranges = cleanIpRules(input.allowedIpRanges);
    const invalid = invalidIpRules(ranges);
    if (invalid.length > 0) throw new BadRequestException(codedError('BAD_REQUEST', 'SECURITY_IP_RULE_INVALID', `Not an IP address or range: ${invalid.join(', ')}`));
    // A list that did not change is not checked again: saving the idle time must not fail because the administrator works from another address.
    const listChanged = JSON.stringify(ranges) !== JSON.stringify(existing.allowedIpRanges);
    if (listChanged && ranges.length > 0 && !ipAllowed(actorIp, ranges)) {
      throw new BadRequestException(codedError('BAD_REQUEST', 'SECURITY_IP_LOCKOUT', `Your own address (${normalizeIp(actorIp)}) is not in the list: you would lose access`));
    }
    const updated: SecurityPolicy = { idleMinutes: input.idleMinutes, twoFactorRoles: cleanTwoFactorRoles(input.twoFactorRoles), allowedIpRanges: ranges, showUserSessions: input.showUserSessions };
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { sessionIdleMinutes: updated.idleMinutes, twoFactorRoles: updated.twoFactorRoles, allowedIpRanges: updated.allowedIpRanges, showUserSessions: updated.showUserSessions },
    });

    if (JSON.stringify(existing) !== JSON.stringify(updated)) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.security_policy_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Sign-in security: idle logout ${updated.idleMinutes} min, two-step roles ${updated.twoFactorRoles.join(', ') || 'none'}, ${updated.allowedIpRanges.length} allowed address rules`,
        metadata: { before: existing, after: updated },
      });
    }
    return updated;
  }

  /** Stage 27.19: the sign-in journal of the whole organization, newest first; `outcome` narrows it, `limit` caps it. */
  async listLoginEvents(organizationId: string, query: { outcome?: string | undefined; limit?: number | undefined }) {
    const events = await this.prisma.loginEvent.findMany({
      where: { organizationId, ...(query.outcome ? { outcome: query.outcome } : {}) },
      select: { id: true, outcome: true, deviceLabel: true, ipMasked: true, createdAt: true, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(query.limit ?? 50, 1), 200),
    });
    return { items: events.map(({ user, ...event }) => ({ ...event, userId: user.id, userName: `${user.lastName} ${user.firstName}`.trim(), userEmail: user.email })) };
  }

  /** Stage 27.19: ends every session of every other person in the organization; the caller's own sessions stay. */
  async revokeAllSessions(organizationId: string, actorId: string) {
    const result = await this.prisma.session.updateMany({ where: { organizationId, revokedAt: null, userId: { not: actorId } }, data: { revokedAt: new Date() } });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'user.sessions_revoked_all',
      targetType: 'organization',
      targetId: organizationId,
      summary: `Ended ${result.count} session(s) of all other users`,
      metadata: { count: result.count },
    });
    return { revoked: result.count };
  }

  async getQrLoginPolicy(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({ where: { id: organizationId }, select: { id: true } });
    if (!organization) throw new NotFoundException('Organization not found');
    return loadQrLoginPolicy(this.prisma, organizationId);
  }

  /** PR 505: applies to the next request; sessions already opened by QR end at their own term (or when the person ends them). */
  async updateQrLoginPolicy(organizationId: string, input: QrLoginPolicyInput, actorId: string | null = null) {
    const existing = await this.getQrLoginPolicy(organizationId);
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { qrLoginEnabled: input.enabled, qrLoginSessionHours: input.sessionHours, qrLoginRoles: input.roles },
    });
    const updated: QrLoginPolicy = { enabled: input.enabled, sessionHours: input.sessionHours, roles: input.roles };
    if (JSON.stringify(existing) !== JSON.stringify(updated)) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.qr_login_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Sign-in by QR: ${updated.enabled ? 'on' : 'off'}, session ${updated.sessionHours} h, roles ${updated.roles.join(', ') || 'none'}`,
        metadata: { before: existing, after: updated },
      });
    }
    return updated;
  }

  async getBadgePolicy(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({ where: { id: organizationId }, select: { id: true } });
    if (!organization) throw new NotFoundException('Organization not found');
    return loadBadgePolicy(this.prisma, organizationId);
  }

  /** PR 506: applies to the next scan; open kiosk sessions keep their idle time until they renew. */
  async updateBadgePolicy(organizationId: string, input: BadgePolicyInput, actorId: string | null = null) {
    const existing = await this.getBadgePolicy(organizationId);
    await this.prisma.organization.update({ where: { id: organizationId }, data: { badgePinRequired: input.pinRequired, badgeIdleMinutes: input.idleMinutes } });
    const updated: BadgePolicy = { pinRequired: input.pinRequired, idleMinutes: input.idleMinutes };
    if (JSON.stringify(existing) !== JSON.stringify(updated)) {
      await this.auditLog.record({
        organizationId, actorId, action: 'organization.badge_policy_updated', targetType: 'organization', targetId: organizationId,
        summary: `Badge sign-in: PIN ${updated.pinRequired ? 'required' : 'not required'}, idle ${updated.idleMinutes} min`,
        metadata: { before: existing, after: updated },
      });
    }
    return updated;
  }

  async getVoicePolicy(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({ where: { id: organizationId }, select: { id: true } });
    if (!organization) throw new NotFoundException('Organization not found');
    return loadVoicePolicy(this.prisma, organizationId);
  }

  /**
   * PR 511: applies to the next recording; saved recordings stay. The write only succeeds against the version the
   * administrator saw, so two administrators cannot overwrite each other unnoticed (409).
   */
  async updateVoicePolicy(organizationId: string, input: VoicePolicyInput, actorId: string | null = null) {
    const existing = await this.getVoicePolicy(organizationId);
    const changed = await this.prisma.organization.updateMany({
      where: { id: organizationId, voiceSettingsVersion: input.version },
      data: {
        dictationEnabled: input.dictationEnabled,
        voiceNotesEnabled: input.voiceNotesEnabled,
        voiceNoteMaxSeconds: input.maxSeconds,
        voiceNotesPerComment: input.perComment,
        voiceSettingsVersion: { increment: 1 },
      },
    });
    if (changed.count === 0) throw new ConflictException('The settings were changed by someone else; reload and try again');
    const updated: VoicePolicy = { dictationEnabled: input.dictationEnabled, voiceNotesEnabled: input.voiceNotesEnabled, maxSeconds: input.maxSeconds, perComment: input.perComment, version: input.version + 1 };
    const before = { dictationEnabled: existing.dictationEnabled, voiceNotesEnabled: existing.voiceNotesEnabled, maxSeconds: existing.maxSeconds, perComment: existing.perComment };
    const after = { dictationEnabled: updated.dictationEnabled, voiceNotesEnabled: updated.voiceNotesEnabled, maxSeconds: updated.maxSeconds, perComment: updated.perComment };
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      await this.auditLog.record({
        organizationId, actorId, action: 'organization.voice_policy_updated', targetType: 'organization', targetId: organizationId,
        summary: `Checklist comments: dictation ${updated.dictationEnabled ? 'on' : 'off'}, voice ${updated.voiceNotesEnabled ? 'on' : 'off'}, ${updated.maxSeconds} s, ${updated.perComment} per comment`,
        metadata: { before, after },
      });
    }
    return updated;
  }

  async getLoginProtection(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({ where: { id: organizationId }, select: { id: true } });
    if (!organization) throw new NotFoundException('Organization not found');

    return loadLoginProtection(this.prisma, organizationId);
  }

  /** PR 493: new limits apply to the next failed attempt; accounts that are already locked keep their lock until an administrator lifts it. */
  async updateLoginProtection(organizationId: string, input: LoginProtectionInput, actorId: string | null = null) {
    const existing = await this.getLoginProtection(organizationId);
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { loginMaxFailures: input.maxFailures, loginFailureWindowMinutes: input.windowMinutes, loginLockMinutes: input.lockMinutes, loginLogRetentionDays: input.logRetentionDays ?? existing.logRetentionDays },
    });
    const updated: LoginProtection = { maxFailures: input.maxFailures, windowMinutes: input.windowMinutes, lockMinutes: input.lockMinutes, logRetentionDays: input.logRetentionDays ?? existing.logRetentionDays };

    if (existing.maxFailures !== updated.maxFailures || existing.windowMinutes !== updated.windowMinutes || existing.lockMinutes !== updated.lockMinutes || existing.logRetentionDays !== updated.logRetentionDays) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.login_protection_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Sign-in protection: ${updated.maxFailures} failures in ${updated.windowMinutes} min lock for ${updated.lockMinutes} min, sign-in log kept ${updated.logRetentionDays} days`,
        metadata: { before: existing, after: updated },
      });
    }
    return updated;
  }

  async getThemeSettings(organizationId: string) {
    const themeSettings = await this.findRawThemeSettings(organizationId);

    return { themeSettings: await this.withResolvedLogoUrl(themeSettings) };
  }

  async updateThemeSettings(organizationId: string, themeSettings: ThemeSettingsInput, actorId: string | null = null) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;

    const updated = await this.prisma.organizationTheme.upsert({
      where: { organizationId },
      create: {
        organizationId,
        settings: this.withStartBackgrounds(themeSettings, existing?.startBackgrounds),
        logoObjectKey: existing?.logoObjectKey,
        logoMimeType: existing?.logoMimeType,
      },
      update: { settings: this.withStartBackgrounds(themeSettings, existing?.startBackgrounds) },
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'organization.theme_updated',
      targetType: 'organization',
      targetId: organizationId,
      summary: 'Updated organization theme settings',
    });

    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  async uploadLogo(organizationId: string, file: Express.Multer.File) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const previousLogoObjectKey = existing?.logoObjectKey;

    const logoObjectKey = await this.uploadService.uploadOrganizationLogo(file, organizationId);

    const updated = await this.prisma.organizationTheme.upsert({
      where: { organizationId },
      create: {
        organizationId,
        settings: this.settingsDocument(existing),
        logoObjectKey,
        logoMimeType: file.mimetype,
      },
      update: { logoObjectKey, logoMimeType: file.mimetype },
    });

    if (previousLogoObjectKey) {
      await this.uploadService.deleteObject(previousLogoObjectKey).catch(() => undefined);
    }

    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  /** Public, no sign-in: only the addresses of the start-page pictures of one organization (by id or short name) and the dimming. Nothing else of the theme. */
  async getPublicStartPages(organizationIdOrSlug: string) {
    const key = organizationIdOrSlug.trim().toLowerCase();
    const where = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(key) ? { id: key } : { slug: key };
    const organization = await this.prisma.organization.findFirst({ where: { ...where, deletedAt: null }, select: { theme: true } });
    const stored = ((organization?.theme?.settings ?? {}) as StoredThemeSettings).startBackgrounds;
    return this.resolveStartBackgrounds(stored);
  }

  async uploadStartBackground(organizationId: string, page: StartBackgroundPage, file: Express.Multer.File) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const current: StoredStartBackgrounds = existing?.startBackgrounds ?? {};
    const previous = pickBackground(current, page);

    const objectKey = await this.uploadService.uploadOrganizationBackground(file, organizationId);
    const updated = await this.saveStartBackgrounds(organizationId, existing, replaceBackground(current, page, { objectKey, mimeType: file.mimetype }));

    if (previous) await this.uploadService.deleteObject(previous.objectKey).catch(() => undefined);
    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  async removeStartBackground(organizationId: string, page: StartBackgroundPage) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const current: StoredStartBackgrounds = existing?.startBackgrounds ?? {};
    const previous = pickBackground(current, page);
    if (!previous) return { themeSettings: await this.withResolvedLogoUrl(existing as unknown as Prisma.JsonValue) };

    const updated = await this.saveStartBackgrounds(organizationId, existing, replaceBackground(current, page, undefined));
    await this.uploadService.deleteObject(previous.objectKey).catch(() => undefined);
    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  async updateStartBackgroundDim(organizationId: string, dim: number) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const updated = await this.saveStartBackgrounds(organizationId, existing, { ...(existing?.startBackgrounds ?? {}), dim });
    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  private saveStartBackgrounds(organizationId: string, existing: StoredThemeSettings | null, backgrounds: StoredStartBackgrounds) {
    const settings = this.withStartBackgrounds(this.settingsDocument(existing) as Partial<ThemeSettingsInput>, backgrounds);
    return this.prisma.organizationTheme.upsert({
      where: { organizationId },
      create: { organizationId, settings, logoObjectKey: existing?.logoObjectKey, logoMimeType: existing?.logoMimeType },
      update: { settings },
    });
  }

  private withStartBackgrounds(settings: Partial<ThemeSettingsInput>, backgrounds: StoredStartBackgrounds | undefined): Prisma.InputJsonValue {
    const clean = { ...settings } as Record<string, unknown>;
    delete clean['startBackgrounds'];
    const hasPicture = backgrounds && (['all', ...START_PAGES] as const).some((page) => backgrounds[page]);
    return (hasPicture || backgrounds?.dim !== undefined ? { ...clean, startBackgrounds: backgrounds } : clean) as Prisma.InputJsonValue;
  }

  private async resolveStartBackgrounds(stored: StoredStartBackgrounds | undefined, fallbackToAll = true) {
    const url = async (page: StartBackgroundPage) => {
      const picture = stored?.[page];
      return picture ? this.uploadService.getInlinePresignedUrl(picture.objectKey, picture.mimeType) : null;
    };
    const all = await url('all');
    const [login, activate, badge] = await Promise.all(START_PAGES.map(async (page) => (await url(page)) ?? (fallbackToAll ? all : null)));
    return { login, activate, badge, all, dim: stored?.dim ?? DEFAULT_BACKGROUND_DIM };
  }

  async resetThemeSettings(organizationId: string, actorId: string | null = null) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;

    for (const picture of Object.values(existing?.startBackgrounds ?? {})) {
      if (typeof picture === 'object' && picture) await this.uploadService.deleteObject(picture.objectKey).catch(() => undefined);
    }

    if (existing?.logoObjectKey) {
      await this.uploadService.deleteObject(existing.logoObjectKey).catch(() => undefined);
    }

    await this.prisma.organizationTheme.deleteMany({ where: { organizationId } });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'organization.theme_reset',
      targetType: 'organization',
      targetId: organizationId,
      summary: 'Reset organization theme settings to defaults',
    });

    return { themeSettings: null };
  }

  private async findRawThemeSettings(organizationId: string): Promise<Prisma.JsonValue | null> {
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { theme: true },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization.theme ? (this.toStoredThemeSettings(organization.theme) as unknown as Prisma.JsonValue) : null;
  }

  private toStoredThemeSettings(theme: { settings: Prisma.JsonValue; logoObjectKey: string | null; logoMimeType: string | null }) {
    return {
      ...(theme.settings as Partial<ThemeSettingsInput>),
      ...(theme.logoObjectKey ? { logoObjectKey: theme.logoObjectKey } : {}),
      ...(theme.logoMimeType ? { logoMimeType: theme.logoMimeType } : {}),
    };
  }

  private settingsDocument(theme: StoredThemeSettings | null): Prisma.InputJsonValue {
    if (!theme) return {};

    const settings = { ...theme };
    delete settings.logoObjectKey;
    delete settings.logoMimeType;

    return settings as Prisma.InputJsonValue;
  }

  private async withResolvedLogoUrl(themeSettings: Prisma.JsonValue | null): Promise<Prisma.JsonValue | null> {
    const settings = themeSettings as StoredThemeSettings | null;
    if (!settings) return themeSettings;

    const withLogo: Record<string, unknown> = { ...settings };
    if (settings.logoObjectKey) {
      withLogo['logoUrl'] = await this.uploadService.getInlinePresignedUrl(settings.logoObjectKey, settings.logoMimeType ?? 'image/png');
    }
    // The administrator's page gets the addresses and the dimming; object keys never leave the server.
    if (settings.startBackgrounds) {
      withLogo['startBackgrounds'] = await this.resolveStartBackgrounds(settings.startBackgrounds, false);
    }

    return (settings.logoObjectKey || settings.startBackgrounds ? withLogo : themeSettings) as unknown as Prisma.JsonValue;
  }

  private async ensureOrganizationSlugIsAvailable(slug: string) {
    const existingOrganization = await this.prisma.organization.findFirst({
      where: {
        slug,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existingOrganization) {
      throw new ConflictException('Organization slug already exists');
    }
  }

  private async ensureAdminEmailIsAvailable(email: string) {
    const existingUser = await this.prisma.user.findFirst({
      where: {
        email,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('Admin email already exists');
    }
  }
}
