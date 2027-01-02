import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { loadBadgePolicy, type BadgePolicy } from '../../common/badge.js';
import { codedError } from '../../common/coded-error.js';
import { ipAllowed, normalizeIp } from '../../common/ip-allowlist.js';
import { loadLoginProtection, type LoginProtection } from '../../common/login-protection.js';
import { loadQrLoginPolicy, type QrLoginPolicy } from '../../common/qr-login.js';
import { cleanIpRules, cleanTwoFactorRoles, invalidIpRules, loadSecurityPolicy, type SecurityPolicy } from '../../common/security-policy.js';
import { loadVoicePolicy, type VoicePolicy } from '../../common/voice-policy.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogService } from '../audit-log/public.js';
import type { BadgePolicyInput, LoginProtectionInput, PasswordPolicyInput, QrLoginPolicyInput, SecurityPolicyInput, VoicePolicyInput } from './organizations.schemas.js';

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

/** The sign-in and comment rules an administrator sets for the organization; a change is written to the journal. */
export class OrganizationPolicies {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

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
}
