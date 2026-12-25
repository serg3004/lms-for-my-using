import { describe, expect, it } from 'vitest';

import { formatAgo } from './relativeTime.js';

describe('formatAgo (stage 28.4)', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  it('says «только что», hours, «вчера» and days in the language of the interface', () => {
    expect(formatAgo(now - 5_000, 'ru', now)).toBe('сейчас');
    expect(formatAgo(now - 2 * 3_600_000, 'ru', now)).toBe('2 часа назад');
    expect(formatAgo(now - 86_400_000, 'ru', now)).toBe('вчера');
    expect(formatAgo(now - 11 * 86_400_000, 'en', now)).toBe('11 days ago');
  });
});
