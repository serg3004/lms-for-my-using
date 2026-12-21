import { describe, expect, it } from 'vitest';

import { passwordMeter, passwordRules, policyLevel, policyScore, RECOMMENDED, type PolicyForm } from './passwordPolicyLogic.js';

const none = { admin: false, manager: false, instructor: false, mentor: false, learner: false };
const weak: PolicyForm = { min: 6, up: false, low: false, dig: false, spec: false, common: false, pers: false, exp: 0, hist: 0, fails: 15, lock: 1, idle: 0, mfa: none };

describe('policyScore', () => {
  it('rates an empty policy as weak and the recommended one as strong', () => {
    expect(policyLevel(policyScore(weak))).toBe('weak');
    expect(policyLevel(policyScore({ ...RECOMMENDED, mfa: none }))).toBe('strong');
  });

  it('stays between 0 and 100', () => {
    expect(policyScore({ ...weak, min: 5 })).toBeGreaterThanOrEqual(0);
    expect(policyScore({ ...RECOMMENDED, min: 32, mfa: none })).toBeLessThanOrEqual(100);
  });
});

describe('passwordRules', () => {
  const policy: PolicyForm = { ...RECOMMENDED, mfa: none };
  const person = { firstName: 'Ivan', lastName: 'Petrov', email: 'ivan.petrov@example.com' };

  it('lists only the rules the policy asks for and marks the ones that are met', () => {
    const result = passwordRules('Tulip7Garden!x', policy, person);
    expect(result.map((rule) => rule.key)).toEqual(['min', 'upper', 'lower', 'digit', 'special', 'common', 'personal']);
    expect(result.every((rule) => rule.ok)).toBe(true);
    expect(passwordRules('abc', { ...weak, min: 6 }, person).map((rule) => rule.key)).toEqual(['min']);
  });

  it('finds what is missing', () => {
    const failed = passwordRules('ivan12345678', policy, person).filter((rule) => !rule.ok).map((rule) => rule.key);
    expect(failed).toEqual(['upper', 'special', 'personal']);
    expect(passwordRules('qwerty123456', policy, person).find((rule) => rule.key === 'common')?.ok).toBe(false);
  });
});

describe('passwordMeter', () => {
  it('counts length, case, digits with symbols', () => {
    expect(passwordMeter('')).toBe(0);
    expect(passwordMeter('abcdefgh')).toBe(1);
    expect(passwordMeter('Abcdefgh1!xy')).toBe(4);
  });
});
