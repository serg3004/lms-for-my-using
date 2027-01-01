import { describe, expect, it } from 'vitest';

import { section } from './textSections.js';

const spacesResources = section('spaces');

function keys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => (typeof entry === 'object' && entry !== null ? keys(entry as Record<string, unknown>, `${prefix}${key}.`) : [`${prefix}${key}`]));
}

describe('spaces texts (stage 27.21)', () => {
  it('has the same keys in every language', () => {
    const english = keys(spacesResources.en).sort();
    for (const locale of ['ru', 'kk', 'zh'] as const) expect(keys(spacesResources[locale]).sort()).toEqual(english);
  });

  it('keeps the interpolation placeholders of every text in every language', () => {
    const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join();
    const flat = (locale: 'en' | 'ru' | 'kk' | 'zh') => Object.fromEntries(keys(spacesResources[locale]).map((key) => [key, key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], spacesResources[locale]) as string]));
    const english = flat('en');
    for (const locale of ['ru', 'kk', 'zh'] as const) {
      const other = flat(locale);
      for (const key of Object.keys(english)) expect(placeholders(other[key] ?? ''), `${locale}:${key}`).toBe(placeholders(english[key] ?? ''));
    }
  });
});

