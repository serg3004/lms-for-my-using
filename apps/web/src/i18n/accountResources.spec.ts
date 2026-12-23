import { describe, expect, it } from 'vitest';

import { accountResources } from './accountResources.js';

describe('switch-account texts', () => {
  it('has the same keys in every language', () => {
    const english = Object.keys(accountResources.en).sort();
    for (const locale of ['ru', 'kk', 'zh'] as const) expect(Object.keys(accountResources[locale]).sort()).toEqual(english);
  });
});
