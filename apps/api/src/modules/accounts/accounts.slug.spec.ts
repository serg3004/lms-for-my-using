import { SPACE_COLORS } from './accounts.schemas.js';
import { defaultSpaceColor, spaceSlug } from './accounts.slug.js';

describe('space names', () => {
  it('turns a Russian or Kazakh name into an address-safe slug with a random tail', () => {
    const slug = spaceSlug('Склад № 2, Алматы');
    expect(slug).toMatch(/^sklad-2-almaty-[0-9a-f]{6}$/);
    expect(spaceSlug('Қазақстан')).toMatch(/^kazakstan-[0-9a-f]{6}$/);
    expect(spaceSlug('Склад')).not.toBe(spaceSlug('Склад'));
  });

  it('never returns an empty base', () => {
    expect(spaceSlug('!!!')).toMatch(/^space-[0-9a-f]{6}$/);
    expect(spaceSlug('中文')).toMatch(/^space-[0-9a-f]{6}$/);
  });

  it('keeps the slug short enough for the organization column', () => {
    expect(spaceSlug('a'.repeat(300)).length).toBeLessThanOrEqual(57);
  });

  it('gives the same default colour to the same space', () => {
    expect(defaultSpaceColor('abc', SPACE_COLORS)).toBe(defaultSpaceColor('abc', SPACE_COLORS));
    expect(SPACE_COLORS).toContain(defaultSpaceColor('another-id', SPACE_COLORS));
  });
});
