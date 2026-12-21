import type { PrismaService } from '../database/prisma.service.js';
import { isValidIpRule, maxAllowedIpRules } from './ip-allowlist.js';

/** Stage 27.19: sign-in rules that sit beside the password policy: idle logout, two-step sign-in by role, allowed addresses. */
export const sessionIdleRange = { min: 0, max: 480, default: 0 } as const;

/** Roles that can be asked for the two-step sign-in. */
export const twoFactorRoleValues = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const;
export type TwoFactorRole = (typeof twoFactorRoleValues)[number];

export type SecurityPolicy = {
  /** Minutes without activity after which a session ends; 0 = never. */
  idleMinutes: number;
  /** Roles that must sign in with a code from an authenticator app. */
  twoFactorRoles: TwoFactorRole[];
  /** Allowed IP addresses or IPv4 ranges (CIDR); empty = any address. */
  allowedIpRanges: string[];
  /** Whether a user sees the list of their own sessions in the profile. */
  showUserSessions: boolean;
};

export const defaultSecurityPolicy: SecurityPolicy = { idleMinutes: sessionIdleRange.default, twoFactorRoles: [], allowedIpRanges: [], showUserSessions: true };

export function cleanTwoFactorRoles(values: readonly string[]): TwoFactorRole[] {
  return twoFactorRoleValues.filter((role) => values.includes(role));
}

export function cleanIpRules(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].slice(0, maxAllowedIpRules);
}

export function invalidIpRules(values: readonly string[]): string[] {
  return values.filter((value) => !isValidIpRule(value));
}

export async function loadSecurityPolicy(prisma: Pick<PrismaService, 'organization'>, organizationId: string): Promise<SecurityPolicy> {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId },
    select: { sessionIdleMinutes: true, twoFactorRoles: true, allowedIpRanges: true, showUserSessions: true },
  });
  if (!organization) return defaultSecurityPolicy;
  return {
    idleMinutes: organization.sessionIdleMinutes ?? sessionIdleRange.default,
    twoFactorRoles: cleanTwoFactorRoles(organization.twoFactorRoles ?? []),
    allowedIpRanges: organization.allowedIpRanges ?? [],
    showUserSessions: organization.showUserSessions ?? true,
  };
}
