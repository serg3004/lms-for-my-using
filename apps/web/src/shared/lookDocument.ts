import { pickLook, THEME_CSS_KEYS, type ThemeSettings } from './theme.js';

/** Stage 27.20: the appearance as text (the «Import and export» tab). Everything the page can set; the logo stays with the organization. */
export function exportLook(settings: ThemeSettings): string {
  const rest: Record<string, unknown> = { ...settings };
  delete rest['logoObjectKey'];
  delete rest['logoUrl'];
  return JSON.stringify(rest, null, 2);
}

/** Reads an exported appearance on top of the current one. Unknown keys and wrong values are dropped; `null` if the text is not an appearance at all. */
export function parseLook(text: string, base: ThemeSettings): ThemeSettings | null {
  let document: unknown;
  try { document = JSON.parse(text); } catch { return null; }
  if (!document || typeof document !== 'object' || Array.isArray(document)) return null;
  const source = document as Record<string, unknown>;
  const next: ThemeSettings = { ...base };
  let found = 0;
  for (const key of THEME_CSS_KEYS) {
    const value = source[key];
    if (typeof value === 'string' && value.trim() && value.length <= 160) { next[key] = value.trim(); found += 1; }
  }
  const name = source['platformName'];
  if (typeof name === 'string' && name.trim() && name.length <= 120) { next.platformName = name.trim(); found += 1; }
  const look = pickLook(source);
  Object.assign(next, look);
  found += Object.keys(look).length;
  return found ? next : null;
}
