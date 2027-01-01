import { describe, expect, it } from 'vitest';

import { section } from './textSections.js';

const accountResources = section('account');

describe('switch-account texts', () => {
  it('has the same keys in every language', () => {
    const english = Object.keys(accountResources.en).sort();
    for (const locale of ['ru', 'kk', 'zh'] as const) expect(Object.keys(accountResources[locale]).sort()).toEqual(english);
  });
});
