import { describe, expect, it } from 'vitest';

import login from './login-prototype-final-alignment.css?inline';
import tokens from './tokens.css?inline';

/** PR 617: the outlined secondary button of the sign-in pages was invisible (no text colour of its own). It must name a text colour that reads on the card in every theme. */
function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
const ratio = (a: string, b: string) => { const [l, d] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (l! + 0.05) / (d! + 0.05); };

const rule = [...login.matchAll(/(?:^|[}\n])\.password-reset-secondary\s*\{([^}]*)\}/g)].map((match) => match[1]).join('\n');

describe('secondary button of the sign-in pages (PR 617)', () => {
  it('has its own text colour, border and a transparent background', () => {
    expect(rule).toMatch(/color:\s*var\(--color-primary\)/);
    expect(rule).toMatch(/border:\s*1\.5px solid var\(--color-primary\)/);
    expect(rule).toMatch(/background:\s*transparent/);
  });

  it.each([
    ['light', /:root,[\s\S]*?\{([^}]*)\}/],
    ['dark', /:root\[data-theme='dark'\],[\s\S]*?\{([^}]*)\}/],
    ['contrast', /:root\[data-theme='contrast'\]\s*\{([^}]*)\}/],
  ])('%s theme: the text reads on the card at 4.5:1 or more', (_name, pattern) => {
    const block = tokens.match(pattern)?.[1] ?? '';
    const primary = block.match(/--color-primary:\s*(#[0-9a-f]{6})/i)?.[1];
    const surface = block.match(/--color-surface:\s*(#[0-9a-f]{6})/i)?.[1];
    expect(primary).toBeDefined();
    expect(surface).toBeDefined();
    expect(ratio(primary!, surface!)).toBeGreaterThanOrEqual(4.5);
  });
});
