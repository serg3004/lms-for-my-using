import { longreadBlockSettingsSchema, longreadMotionSchema } from './longread-theme.js';
import { describe, expect, it } from 'vitest';
import { accentOnDark, accentReadable, chapterBackgroundSchema, fontFamilyOf, longreadThemeSchema, THEME_DARK_PAPER, themeFontFileIds } from './longread-theme.js';
import { appearanceContrast } from './checklist-appearance.js';

const id = '00000000-0000-4000-8000-000000000001';

describe('PR 557 longread theme', () => {
  it('fills defaults and keeps a readable accent', () => {
    expect(longreadThemeSchema.parse({})).toEqual({ accent: null, headingFont: { kind: 'preset', preset: 'system' }, bodyFont: { kind: 'preset', preset: 'system' } });
    expect(longreadThemeSchema.safeParse({ accent: '#1565C0' }).success).toBe(true);
  });
  it('rejects an accent that is not readable on white (below AA) and malformed colours', () => {
    expect(longreadThemeSchema.safeParse({ accent: '#FFEB3B' }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ accent: 'blue' }).success).toBe(false);
    expect(accentReadable('#767676')).toBe(true);
    expect(accentReadable('#999999')).toBe(false);
  });
  it('requires the author to confirm the right to a custom font and refuses unknown keys', () => {
    const custom = { kind: 'custom', fileId: id, name: 'Brand Sans' };
    expect(longreadThemeSchema.safeParse({ bodyFont: { ...custom, rightsConfirmed: true } }).success).toBe(true);
    expect(longreadThemeSchema.safeParse({ bodyFont: custom }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ bodyFont: { ...custom, rightsConfirmed: false } }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ bodyFont: { kind: 'preset', preset: 'comic' } }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ css: 'body{}' }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ bodyFont: { kind: 'custom', fileId: 'x', name: 'a', rightsConfirmed: true } }).success).toBe(false);
  });
  it('lists custom font files and builds the family names', () => {
    const theme = longreadThemeSchema.parse({ headingFont: { kind: 'custom', fileId: id.toUpperCase(), name: 'A', rightsConfirmed: true }, bodyFont: { kind: 'preset', preset: 'serif' } });
    expect(themeFontFileIds(theme)).toEqual([id]);
    expect(fontFamilyOf(theme.headingFont, 'heading')).toMatch(/^"lr-font-heading"/);
    expect(fontFamilyOf(theme.bodyFont, 'body')).toMatch(/serif$/);
  });
  it('keeps chapter backgrounds light enough for the page text', () => {
    expect(chapterBackgroundSchema.safeParse('#FFF4E0').success).toBe(true);
    expect(chapterBackgroundSchema.safeParse('#1B2A41').success).toBe(false);
  });
  it('lightens an accent on the dark page until it is readable and leaves a readable one alone', () => {
    expect(appearanceContrast(accentOnDark('#1B2A8F'), THEME_DARK_PAPER)).toBeGreaterThanOrEqual(4.5);
    expect(accentOnDark('#9FC5FF')).toBe('#9FC5FF');
  });
});


it('accepts only theme tokens and bounded block appearance settings', () => {
  expect(longreadBlockSettingsSchema.parse({})).toEqual({});
  expect(longreadBlockSettingsSchema.parse({ background: 'accent', backgroundOpacity: 0, paddingTop: 'large', border: true, rounded: true, shadow: true, align: 'end', width: 'full' }))
    .toMatchObject({ background: 'accent', backgroundOpacity: 0, align: 'end' });
  for (const value of [{ background: '#081020' }, { backgroundOpacity: 101 }, { width: '100vw' }, { paddingTop: -1 }, { color: 'red' }]) {
    expect(longreadBlockSettingsSchema.safeParse(value).success).toBe(false);
  }
});

it('keeps animations off by default and bounds the effect settings (PR 588)', () => {
  expect(longreadThemeSchema.parse({}).motion).toBeUndefined();
  expect(longreadMotionSchema.parse({})).toEqual({ enabled: false, effect: 'fade', speed: 'normal', parallax: false, progressBar: false, stickyTitle: false });
  expect(longreadBlockSettingsSchema.parse({ effect: 'up', speed: 'slow', delay: 5 })).toEqual({ effect: 'up', speed: 'slow', delay: 5 });
  for (const value of [{ effect: 'spin' }, { speed: 'instant' }, { delay: 6 }, { delay: 0.5 }]) expect(longreadBlockSettingsSchema.safeParse(value).success).toBe(false);
  expect(longreadMotionSchema.safeParse({ enabled: true, bounce: true }).success).toBe(false);
});

describe('own colours of a longread', () => {
  it('accepts readable page, text and heading colours and refuses ones that do not read', () => {
    expect(longreadThemeSchema.safeParse({ pageBackground: '#FFF8EE', textColor: '#2E2418', headingColor: '#7A4100' }).success).toBe(true);
    expect(longreadThemeSchema.safeParse({ textColor: '#CCCCCC' }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ pageBackground: '#222222' }).success).toBe(false);
    expect(longreadThemeSchema.safeParse({ pageBackground: '#222222', textColor: '#FFFFFF' }).success).toBe(true);
  });
});
