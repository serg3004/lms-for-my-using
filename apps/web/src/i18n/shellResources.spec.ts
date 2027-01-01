import { describe, expect, it } from 'vitest';

import { section } from './textSections.js';

const shellResources = section('shell');

function keys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => (typeof entry === 'object' && entry !== null ? keys(entry as Record<string, unknown>, `${prefix}${key}.`) : [`${prefix}${key}`]));
}

describe('shell texts (stage 28.1)', () => {
  it('has the same keys in every language', () => {
    const english = keys(shellResources.en).sort();
    for (const locale of ['ru', 'kk', 'zh'] as const) expect(keys(shellResources[locale]).sort()).toEqual(english);
  });

  it('keeps the interpolation placeholders of every text in every language', () => {
    const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join();
    const flat = (locale: 'en' | 'ru' | 'kk' | 'zh') => Object.fromEntries(keys(shellResources[locale]).map((key) => [key, key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], shellResources[locale]) as string]));
    const english = flat('en');
    for (const locale of ['ru', 'kk', 'zh'] as const) {
      const other = flat(locale);
      for (const key of Object.keys(english)) expect(placeholders(other[key] ?? ''), `${locale}:${key}`).toBe(placeholders(english[key] ?? ''));
    }
  });
});

