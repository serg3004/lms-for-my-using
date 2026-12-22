/** Stage 27.20: the words of the organization's look (the «Оформление» page). The server stores them, the app applies them. */
export const LOOK_ICONS = ['cap', 'book', 'star', 'layers', 'bot', 'shield'] as const;
export const LOOK_COLOR_MODES = ['system', 'light', 'dark', 'contrast'] as const;
export const LOOK_SIDEBAR_STYLES = ['dark', 'brand', 'light'] as const;
export const LOOK_DENSITIES = ['compact', 'normal', 'loose'] as const;
export const LOOK_FONT_SIZES = ['small', 'normal', 'large'] as const;

export type LookIcon = (typeof LOOK_ICONS)[number];
export type LookColorMode = (typeof LOOK_COLOR_MODES)[number];
export type LookSidebarStyle = (typeof LOOK_SIDEBAR_STYLES)[number];
export type LookDensity = (typeof LOOK_DENSITIES)[number];
export type LookFontSize = (typeof LOOK_FONT_SIZES)[number];

/** The eight ready colours of the page; the reference calls them indigo, blue, teal, green, amber, crimson, violet and red. */
export const LOOK_SWATCHES = [
  { id: 'indigo', hex: '#4f46e5' },
  { id: 'blue', hex: '#0369a1' },
  { id: 'teal', hex: '#0f766e' },
  { id: 'green', hex: '#067647' },
  { id: 'amber', hex: '#d97706' },
  { id: 'crimson', hex: '#be185d' },
  { id: 'violet', hex: '#6d28d9' },
  { id: 'red', hex: '#b91c1c' },
] as const;
