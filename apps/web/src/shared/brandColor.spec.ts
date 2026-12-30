import { LOOK_SWATCHES } from '@lms/shared/org-look';
import { describe, expect, it } from 'vitest';

import { brandTheme, contrastRatio, readablePrimary } from './brandColor.js';

const soft = (colour: string) => `#${[1, 3, 5].map((at) => Math.round(parseInt(colour.slice(at, at + 2), 16) * 0.11 + 255 * 0.89).toString(16).padStart(2, '0')).join('')}`;

describe('the organisation colour (plan 28.13)', () => {
  // The amber of the offered set is too light for letters on white, so it is darkened like any colour of the person's own.
  it.each(LOOK_SWATCHES.map((swatch) => swatch.hex).filter((hex) => hex !== '#d97706'))('keeps the offered colour %s as it is', (hex) => {
    expect(readablePrimary(hex)).toBe(hex);
  });

  it.each(['#d97706', '#facc15', '#ffffff', '#7dd3fc', '#22c55e', '#f97316'])('darkens %s until white letters and its own letters can be read', (chosen) => {
    const used = readablePrimary(chosen);
    expect(used).not.toBe(chosen);
    expect(contrastRatio(used, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(used, soft(used))).toBeGreaterThanOrEqual(4.5);
  });

  it('leaves a value that is not a colour alone', () => {
    expect(readablePrimary('teal')).toBe('teal');
    expect(brandTheme('#000', '#000', false).primary).toBe('#000');
  });

  it('gives the hover colour and the tints of the colour really used', () => {
    const light = brandTheme('#facc15', '#eab308', false);
    expect(light.hover).not.toBe('#eab308');
    expect(light.soft).toBe(`color-mix(in srgb, ${light.primary} 11%, white)`);
    expect(brandTheme('#047857', '#065f46', false).hover).toBe('#065f46');
  });

  it('lightens less the darker the chosen colour is, so it still reads on the dark ground', () => {
    expect(brandTheme('#047857', '#065f46', true).primary).toBe('color-mix(in srgb, #047857 60%, white)');
    expect(brandTheme('#000000', '#000000', true).primary).not.toContain('#000000 60%');
  });
});
