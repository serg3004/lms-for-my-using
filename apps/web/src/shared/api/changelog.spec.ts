import { describe, expect, it } from 'vitest';

import { changelogLanguage } from './changelog.js';

describe('changelogLanguage', () => {
  it('maps the interface language to one of the four, Russian otherwise', () => {
    expect(changelogLanguage('en-US')).toBe('en');
    expect(changelogLanguage('KK')).toBe('kk');
    expect(changelogLanguage('zh-CN')).toBe('zh');
    expect(changelogLanguage('ru')).toBe('ru');
    expect(changelogLanguage('de')).toBe('ru');
    expect(changelogLanguage(undefined)).toBe('ru');
  });
});
