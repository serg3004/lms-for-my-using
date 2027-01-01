import { describe, expect, it } from 'vitest';

import { section } from './textSections.js';

const peopleResources = section('people');

function keys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => (typeof entry === 'object' && entry !== null ? keys(entry as Record<string, unknown>, `${prefix}${key}.`) : [`${prefix}${key}`]));
}

describe('people texts (stage 28.4)', () => {
  it('has the same keys in every language', () => {
    const english = keys(peopleResources.en).sort();
    for (const locale of ['ru', 'kk', 'zh'] as const) expect(keys(peopleResources[locale]).sort()).toEqual(english);
  });
});
