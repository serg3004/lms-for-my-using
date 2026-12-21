import { apiRequest } from '../apiClient.js';

import type { LoginResponse } from './types.js';

/** Stage 27.19: the sign-in rules of an organization that sit beside the password policy. */
export const TWO_FACTOR_ROLES = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const;
export type TwoFactorRole = (typeof TWO_FACTOR_ROLES)[number];

export type SecurityPolicy = {
  idleMinutes: number;
  twoFactorRoles: TwoFactorRole[];
  allowedIpRanges: string[];
  showUserSessions: boolean;
};

const organizationPath = (organizationId: string) => `/organizations/${encodeURIComponent(organizationId)}`;

export function getSecurityPolicy(organizationId: string) {
  return apiRequest<SecurityPolicy>(`${organizationPath(organizationId)}/security-policy`);
}

export function saveSecurityPolicy(organizationId: string, policy: SecurityPolicy) {
  return apiRequest<SecurityPolicy>(`${organizationPath(organizationId)}/security-policy`, { method: 'PATCH', body: JSON.stringify(policy) });
}

export type OrganizationLoginEvent = {
  id: string;
  outcome: string;
  deviceLabel: string | null;
  ipMasked: string | null;
  createdAt: string;
  userId: string;
  userName: string;
  userEmail: string;
};

export function listLoginEvents(organizationId: string, limit = 50) {
  return apiRequest<{ items: OrganizationLoginEvent[] }>(`${organizationPath(organizationId)}/login-events?limit=${limit}`);
}

export function revokeAllSessions(organizationId: string) {
  return apiRequest<{ revoked: number }>(`${organizationPath(organizationId)}/sessions/revoke-all`, { method: 'POST', body: JSON.stringify({}) });
}

/** The second sign-in step. */
export type TwoFactorChallenge = { twoFactor: 'verify' | 'setup'; challengeToken: string };
export type TwoFactorSetupData = { secret: string; otpauthUri: string };

export const isTwoFactorChallenge = (value: unknown): value is TwoFactorChallenge => typeof value === 'object' && value !== null && 'twoFactor' in value && 'challengeToken' in value;

const post = <T,>(path: string, body: unknown = {}) => apiRequest<T>(path, { method: 'POST', body: JSON.stringify(body) });

export function loginWithCode(challengeToken: string, code: string) {
  return post<LoginResponse>('/auth/login/2fa', { challengeToken, code });
}

export function startLoginTwoFactorSetup(challengeToken: string) {
  return post<TwoFactorSetupData>('/auth/login/2fa/setup', { challengeToken });
}

export function finishLoginTwoFactorSetup(challengeToken: string, code: string) {
  return post<LoginResponse & { recoveryCodes: string[] }>('/auth/login/2fa/confirm', { challengeToken, code });
}

export type TwoFactorStatus = { enabled: boolean; required: boolean; recoveryCodesLeft: number };

export function getTwoFactorStatus() {
  return apiRequest<TwoFactorStatus>('/auth/me/two-factor');
}

export function startTwoFactorSetup() {
  return post<TwoFactorSetupData>('/auth/me/two-factor/setup');
}

export function finishTwoFactorSetup(code: string) {
  return post<{ recoveryCodes: string[] }>('/auth/me/two-factor/confirm', { code });
}

export function disableTwoFactor(password: string) {
  return post<{ enabled: boolean }>('/auth/me/two-factor/disable', { password });
}

export function newRecoveryCodes(password: string) {
  return post<{ recoveryCodes: string[] }>('/auth/me/two-factor/recovery-codes', { password });
}

export function resetUserTwoFactor(userId: string) {
  return post<{ removed: boolean }>(`/users/${encodeURIComponent(userId)}/two-factor/reset`);
}
