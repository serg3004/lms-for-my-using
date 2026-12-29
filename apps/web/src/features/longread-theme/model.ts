import type { CSSProperties } from 'react';
import './theme.css';
import { accentOnDark, chapterBackgroundSchema, DEFAULT_LONGREAD_THEME, fontFamilyOf, LONGREAD_DEFAULT_ACCENT, longreadThemeSchema, type LongreadTheme } from '@lms/shared/longread-theme';

type Vars = CSSProperties & Record<`--${string}`, string>;

/** A theme from the server, or null when it is missing or does not pass the rules: the reader then keeps the plain look. */
export function readTheme(raw: unknown): LongreadTheme | null {
  const parsed = longreadThemeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
export const readBackground = (raw: unknown): string | null => {
  const parsed = chapterBackgroundSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

/**
 * The class and the CSS variables of a themed reader; the stylesheet decides where each one is used (light, dark, contrast).
 * A longread has its own colours: without an accent of its own it uses the longread default, never the colour of the LMS appearance.
 */
export function themeProps(raw: unknown): { className: string; style: Vars } {
  const theme = readTheme(raw) ?? DEFAULT_LONGREAD_THEME;
  const accent = theme.accent ?? LONGREAD_DEFAULT_ACCENT;
  const style: Vars = { '--lr-heading': fontFamilyOf(theme.headingFont, 'heading'), '--lr-body': fontFamilyOf(theme.bodyFont, 'body'), '--lr-accent-light': accent, '--lr-accent-dark': accentOnDark(accent) };
  const own = Boolean(theme.pageBackground || theme.textColor || theme.headingColor);
  if (theme.pageBackground) style['--lr-page'] = theme.pageBackground;
  if (theme.textColor) style['--lr-text'] = theme.textColor;
  if (theme.headingColor) style['--lr-title'] = theme.headingColor;
  return { className: `lr-themed lr-accent${own ? ' lr-colors' : ''}${theme.layout && theme.layout !== 'classic' ? ` lr-layout-${theme.layout}` : ''}`, style };
}
/** The address is only ever put into CSS when it is a plain HTTPS address without quotes, brackets or spaces. */
export const safeFontUrl = (url: string) => /^(?:blob:)?https:\/\/[^\s"'()<>\\]+$/.test(url) ? url : null;
