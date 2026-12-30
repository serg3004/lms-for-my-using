/** Plan 28.13: what the organisation's own main colour turns into on the page, so that text stays readable in both themes. */
const hexParts = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
const toHex = (parts: number[]) => `#${parts.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
/** `percent` of the first colour, the rest of the second: what `color-mix(in srgb, …)` draws. */
const mix = (first: string, second: string, percent: number) => {
  const other = hexParts(second);
  return toHex(hexParts(first).map((channel, index) => (channel * percent + (other[index] ?? 0) * (100 - percent)) / 100));
};

export const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

/** WCAG contrast ratio of two #rrggbb colours (1 to 21). */
export function contrastRatio(first: string, second: string): number {
  const luminance = (hex: string) => {
    const [r = 0, g = 0, b = 0] = hexParts(hex).map((channel) => channel / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high = 0, low = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

/** A darker shade of a #rrggbb colour (`amount` 0 to 1), used for the hover colour. */
export function darken(hex: string, amount: number): string {
  return toHex(hexParts(hex).map((channel) => channel * (1 - amount)));
}

const softOnLight = (colour: string) => mix(colour, '#ffffff', 11);

/**
 * The colour the light theme really uses: the chosen one, or the nearest darker shade on which white letters and which,
 * as letters on its own soft tint, reach 4.5:1. A colour that is not #rrggbb is left as it is.
 */
export function readablePrimary(chosen: string): string {
  if (!isHexColor(chosen)) return chosen;
  let colour = chosen.toLowerCase();
  for (let step = 1; step <= 20 && contrastRatio(colour, softOnLight(colour)) < 4.5; step += 1) colour = darken(chosen, step / 20);
  return colour;
}

/** How much of the chosen colour stays in the lightened colour of the dark theme (60 %, less for a very dark one). */
function darkShare(chosen: string): number {
  const ground = mix(chosen, '#181c24', 22);
  let share = 60;
  while (share > 0 && contrastRatio(mix(chosen, '#ffffff', share), ground) < 4.5) share -= 5;
  return share;
}

export type BrandTheme = { primary: string; hover: string; soft: string; strong: string; border: string };

/** The five brand colours of a theme, derived the way the reference does it from the one the organisation chose. */
export function brandTheme(chosen: string, chosenHover: string, dark: boolean): BrandTheme {
  if (dark) {
    const share = isHexColor(chosen) ? darkShare(chosen) : 60;
    return {
      primary: `color-mix(in srgb, ${chosen} ${share}%, white)`,
      hover: `color-mix(in srgb, ${chosenHover} ${Math.max(share - 15, 0)}%, white)`,
      soft: `color-mix(in srgb, ${chosen} 22%, #181c24)`,
      strong: `color-mix(in srgb, ${chosen} 45%, white)`,
      border: `color-mix(in srgb, ${chosen} 40%, #181c24)`,
    };
  }
  const primary = readablePrimary(chosen);
  return {
    primary,
    hover: primary === chosen.toLowerCase() || !isHexColor(chosen) ? chosenHover : darken(primary, 0.18),
    soft: `color-mix(in srgb, ${primary} 11%, white)`,
    strong: `color-mix(in srgb, ${primary} 70%, black)`,
    border: `color-mix(in srgb, ${primary} 32%, white)`,
  };
}
