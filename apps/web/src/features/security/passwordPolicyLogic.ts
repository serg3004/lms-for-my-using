import type { TwoFactorRole } from '../../shared/api/security.js';

/** The password policy as the form edits it: everything the administrator can set on one screen. */
export type PolicyForm = {
  min: number;
  up: boolean;
  low: boolean;
  dig: boolean;
  spec: boolean;
  common: boolean;
  pers: boolean;
  /** Days until a password must be changed; 0 = never. */
  exp: number;
  hist: number;
  fails: number;
  lock: number;
  /** Minutes without activity until a session ends; 0 = never. */
  idle: number;
  mfa: Record<TwoFactorRole, boolean>;
};

export const RECOMMENDED: Omit<PolicyForm, 'mfa'> = { min: 12, up: true, low: true, dig: true, spec: true, common: true, pers: true, exp: 90, hist: 8, fails: 5, lock: 15, idle: 30 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const compositionScore = (p: PolicyForm) => (p.up ? 6 : 0) + (p.low ? 4 : 0) + (p.dig ? 6 : 0) + (p.spec ? 10 : 0) + (p.common ? 8 : 0) + (p.pers ? 6 : 0);

/** How strong the whole policy is, 0..100: length and composition first, then term, history, lock and idle logout. */
export function policyScore(p: PolicyForm): number {
  let score = Math.min(30, (p.min - 6) * 3) + compositionScore(p);
  score += p.exp > 0 && p.exp <= 90 ? 8 : p.exp > 0 ? 4 : 0;
  score += p.hist >= 3 ? 4 : 0;
  score += p.fails <= 5 ? 6 : p.fails <= 10 ? 3 : 0;
  score += p.lock >= 10 ? 4 : 0;
  score += p.idle > 0 && p.idle <= 30 ? 4 : 0;
  return clamp(Math.round(score), 0, 100);
}

type PolicyLevel = 'weak' | 'medium' | 'strong';
export const policyLevel = (score: number): PolicyLevel => (score >= 70 ? 'strong' : score >= 45 ? 'medium' : 'weak');

type RuleKey = 'min' | 'upper' | 'lower' | 'digit' | 'special' | 'common' | 'personal';
type RuleResult = { key: RuleKey; ok: boolean; n?: number };

const commonStart = /^(password|qwerty|123456|12345678|111111|admin|letmein|welcome|iloveyou|пароль|йцукен)/i;

/** What a sample password must satisfy under the policy; the server checks the same rules when a password is really set. */
export function passwordRules(password: string, p: PolicyForm, person?: { firstName?: string; lastName?: string; email?: string }): RuleResult[] {
  const lower = password.toLowerCase();
  const rules: RuleResult[] = [{ key: 'min', n: p.min, ok: password.length >= p.min }];
  if (p.up) rules.push({ key: 'upper', ok: /\p{Lu}/u.test(password) });
  if (p.low) rules.push({ key: 'lower', ok: /\p{Ll}/u.test(password) });
  if (p.dig) rules.push({ key: 'digit', ok: /\p{N}/u.test(password) });
  if (p.spec) rules.push({ key: 'special', ok: /[^\p{L}\p{N}\s]/u.test(password) });
  if (p.common) rules.push({ key: 'common', ok: password.length > 0 && !commonStart.test(password) && !/^(.)\1+$/.test(password) });
  if (p.pers && person) {
    const parts = [person.firstName, person.lastName, person.email?.split('@')[0]].filter((part): part is string => Boolean(part && part.length >= 3));
    rules.push({ key: 'personal', ok: password.length > 0 && !parts.some((part) => lower.includes(part.toLowerCase())) });
  }
  return rules;
}

/** 0..4 bars for a sample password. */
export function passwordMeter(password: string): number {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/\p{Ll}/u.test(password) && /\p{Lu}/u.test(password)) score += 1;
  if (/\p{N}/u.test(password) && /[^\p{L}\p{N}\s]/u.test(password)) score += 1;
  return Math.min(4, score);
}
