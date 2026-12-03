import type { CSSProperties } from 'react';
import './theme.css';
import { accentOnDark, chapterBackgroundSchema, fontFamilyOf, longreadThemeSchema, type LongreadTheme } from '@lms/shared/longread-theme';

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

/** The class and the CSS variables of a themed reader; the stylesheet decides where each one is used (light, dark, contrast). */
export function themeProps(raw: unknown): { className: string; style: Vars } | null {
  const theme = readTheme(raw);
  if (!theme) return null;
  const style: Vars = { '--lr-heading': fontFamilyOf(theme.headingFont, 'heading'), '--lr-body': fontFamilyOf(theme.bodyFont, 'body') };
  if (theme.accent) { style['--lr-accent-light'] = theme.accent; style['--lr-accent-dark'] = accentOnDark(theme.accent); }
  return { className: `lr-themed${theme.accent ? ' lr-accent' : ''}`, style };
}
/** The address is only ever put into CSS when it is a plain HTTPS address without quotes, brackets or spaces. */
export const safeFontUrl = (url: string) => /^(?:blob:)?https:\/\/[^\s"'()<>\\]+$/.test(url) ? url : null;
