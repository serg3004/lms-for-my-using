import { describe, expect, it } from 'vitest';

import { auditActionKey } from './auditActionKey.js';
import { sections } from './textSections.js';

const securityPolicyResources = sections('passwordPolicy', 'securityPage', 'twoFactor', 'auditPage', 'auditActions');

function keys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => (typeof entry === 'object' && entry !== null ? keys(entry as Record<string, unknown>, `${prefix}${key}.`) : [`${prefix}${key}`]));
}

describe('security policy texts (stage 27.19)', () => {
  it('has the same keys in every language', () => {
    const english = keys(securityPolicyResources.en).sort();
    for (const locale of ['ru', 'kk', 'zh'] as const) expect(keys(securityPolicyResources[locale]).sort()).toEqual(english);
  });

  it('keeps the interpolation placeholders of every text in every language', () => {
    const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join();
    const flat = (locale: 'en' | 'ru' | 'kk' | 'zh') => Object.fromEntries(keys(securityPolicyResources[locale]).map((key) => [key, key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], securityPolicyResources[locale]) as string]));
    const english = flat('en');
    for (const locale of ['ru', 'kk', 'zh'] as const) {
      const other = flat(locale);
      for (const key of Object.keys(english)) expect(placeholders(other[key] ?? ''), `${locale}:${key}`).toBe(placeholders(english[key] ?? ''));
    }
  });

  it('turns an action into a flat key', () => {
    expect(auditActionKey('user.two_factor_reset')).toBe('user_two_factor_reset');
    expect(securityPolicyResources.ru.auditActions[auditActionKey('user.two_factor_reset') as keyof typeof securityPolicyResources.ru.auditActions]).toContain('двухэтапного');
  });
});
