import { LOOK_COLOR_MODES, LOOK_DENSITIES, LOOK_FONT_SIZES, LOOK_ICONS, LOOK_SIDEBAR_STYLES, type LookColorMode, type LookDensity, type LookFontSize, type LookIcon, type LookSidebarStyle } from '@lms/shared/org-look';
import { useSyncExternalStore } from 'react';

import { apiRequest } from './apiClient.js';

export type ThemeSettings = {
  colorPrimary: string;
  colorPrimaryHover: string;
  colorBackground: string;
  colorSurface: string;
  colorSurfaceMuted: string;
  colorBorder: string;
  colorText: string;
  colorTextMuted: string;
  shadowCard: string;
  radiusSm: string;
  radiusMd: string;
  radiusLg: string;
  spacePage: string;
  adminSidebarBackground: string;
  adminSidebarText: string;
  adminSidebarTextMuted: string;
  platformName: string;
  /** Server-managed S3 object key; set by uploadOrganizationLogo, round-tripped as-is. */
  logoObjectKey?: string;
  /** Server-resolved, short-lived display URL for logoObjectKey; not sent back on save. */
  logoUrl?: string;
  /** Stage 27.20: the rest of the «Оформление» page. Absent = the default. */
  icon?: LookIcon;
  colorMode?: LookColorMode;
  sidebarStyle?: LookSidebarStyle;
  density?: LookDensity;
  fontSize?: LookFontSize;
};

export type ThemePreset = {
  id: string;
  label: string;
  settings: ThemeSettings;
};

const storageKey = 'lms.adminThemeSettings';

export const defaultThemeSettings: ThemeSettings = {
  colorPrimary: '#4f46e5',
  colorPrimaryHover: '#4338ca',
  colorBackground: '#f4f5fb',
  colorSurface: '#ffffff',
  colorSurfaceMuted: '#f8fafc',
  colorBorder: '#e3e8ef',
  colorText: '#172033',
  colorTextMuted: '#667085',
  shadowCard: '0 1px 2px rgb(23 32 51 / 5%), 0 8px 28px rgb(23 32 51 / 6%)',
  radiusSm: '6px',
  radiusMd: '12px',
  radiusLg: '20px',
  spacePage: 'clamp(16px, 4vw, 48px)',
  adminSidebarBackground: '#111827',
  adminSidebarText: '#ffffff',
  adminSidebarTextMuted: '#cbd5e1',
  platformName: 'LearnSpace',
};

export const themePresets: ThemePreset[] = [
  {
    id: 'default',
    label: 'Default blue',
    settings: defaultThemeSettings,
  },
  {
    id: 'emerald',
    label: 'Emerald',
    settings: {
      ...defaultThemeSettings,
      colorPrimary: '#047857',
      colorPrimaryHover: '#065f46',
      colorBackground: '#f0fdf4',
      colorSurfaceMuted: '#dcfce7',
      colorBorder: '#bbf7d0',
      adminSidebarBackground: '#065f46',
    },
  },
  {
    id: 'slate',
    label: 'Slate',
    settings: {
      ...defaultThemeSettings,
      colorPrimary: '#334155',
      colorPrimaryHover: '#1e293b',
      colorBackground: '#f8fafc',
      colorSurfaceMuted: '#e2e8f0',
      colorBorder: '#cbd5e1',
    },
  },
];

type CssThemeKey = Exclude<keyof ThemeSettings, 'platformName' | 'logoObjectKey' | 'logoUrl' | 'icon' | 'colorMode' | 'sidebarStyle' | 'density' | 'fontSize'>;

const themeVariables: Record<CssThemeKey, string> = {
  colorPrimary: '--color-primary',
  colorPrimaryHover: '--color-primary-hover',
  colorBackground: '--color-background',
  colorSurface: '--color-surface',
  colorSurfaceMuted: '--color-surface-muted',
  colorBorder: '--color-border',
  colorText: '--color-text',
  colorTextMuted: '--color-text-muted',
  shadowCard: '--shadow-card',
  radiusSm: '--radius-sm',
  radiusMd: '--radius-md',
  radiusLg: '--radius-lg',
  spacePage: '--space-page',
  adminSidebarBackground: '--admin-sidebar-background',
  adminSidebarText: '--admin-sidebar-text',
  adminSidebarTextMuted: '--admin-sidebar-text-muted',
};

export const THEME_CSS_KEYS = Object.keys(themeVariables) as CssThemeKey[];

function normalizeThemeSettings(value: unknown): ThemeSettings {
  if (!value || typeof value !== 'object') {
    return defaultThemeSettings;
  }

  const candidate = value as Partial<Record<keyof ThemeSettings, unknown>>;

  const settings = (Object.keys(themeVariables) as Array<CssThemeKey>).reduce<ThemeSettings>(
    (settings, key) => ({
      ...settings,
      [key]: typeof candidate[key] === 'string' ? candidate[key] : defaultThemeSettings[key],
    }),
    defaultThemeSettings,
  );

  return {
    ...settings,
    platformName: typeof candidate.platformName === 'string' ? candidate.platformName : defaultThemeSettings.platformName,
    logoObjectKey: typeof candidate.logoObjectKey === 'string' ? candidate.logoObjectKey : undefined,
    logoUrl: typeof candidate.logoUrl === 'string' ? candidate.logoUrl : undefined,
    ...pickLook(candidate),
  };
}

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined => (list as readonly unknown[]).includes(value) ? (value as T) : undefined;

/** Only the values the page knows; anything else is dropped, so an old or edited document never breaks the app. */
export function pickLook(candidate: Record<string, unknown>): Partial<Pick<ThemeSettings, 'icon' | 'colorMode' | 'sidebarStyle' | 'density' | 'fontSize'>> {
  const look = {
    icon: oneOf(LOOK_ICONS, candidate['icon']), colorMode: oneOf(LOOK_COLOR_MODES, candidate['colorMode']), sidebarStyle: oneOf(LOOK_SIDEBAR_STYLES, candidate['sidebarStyle']),
    density: oneOf(LOOK_DENSITIES, candidate['density']), fontSize: oneOf(LOOK_FONT_SIZES, candidate['fontSize']),
  };
  return Object.fromEntries(Object.entries(look).filter(([, value]) => value !== undefined));
}

/** The three sidebar colours of a sidebar style; «brand» is a mix of the main colour and a dark ground, so it follows the colour. */
export function sidebarColors(style: LookSidebarStyle, primary: string): Pick<ThemeSettings, 'adminSidebarBackground' | 'adminSidebarText' | 'adminSidebarTextMuted'> {
  if (style === 'brand') return { adminSidebarBackground: `color-mix(in srgb, ${primary} 52%, #0b1020)`, adminSidebarText: '#ffffff', adminSidebarTextMuted: '#e2e8f0' };
  if (style === 'light') return { adminSidebarBackground: '#ffffff', adminSidebarText: '#172033', adminSidebarTextMuted: '#475467' };
  return { adminSidebarBackground: defaultThemeSettings.adminSidebarBackground, adminSidebarText: defaultThemeSettings.adminSidebarText, adminSidebarTextMuted: defaultThemeSettings.adminSidebarTextMuted };
}

const hexParts = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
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
  return `#${hexParts(hex).map((channel) => Math.round(channel * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
}

/** Values that were the default before the "C + indigo" refresh (PR 566). A saved theme still holding one of them is treated as "not customised", so it follows the new default look. */
const legacyDefaults: Partial<Record<CssThemeKey, string>> = {
  colorBackground: '#f5f7fb',
  shadowCard: '0 8px 24px rgb(23 32 51 / 5%)',
  radiusMd: '11px',
  radiusLg: '18px',
};

/** Organisation colours that only make sense on the light theme; in the dark theme the dark tokens win. */
const lightOnlyKeys: ReadonlySet<CssThemeKey> = new Set<CssThemeKey>([
  'colorBackground',
  'colorSurface',
  'colorSurfaceMuted',
  'colorBorder',
  'colorText',
  'colorTextMuted',
  'shadowCard',
  'adminSidebarBackground',
  'adminSidebarText',
  'adminSidebarTextMuted',
]);

function isDefaultValue(key: CssThemeKey, value: string) {
  const normalized = value.trim().toLowerCase();

  return normalized === defaultThemeSettings[key].toLowerCase() || normalized === legacyDefaults[key]?.toLowerCase();
}

let appliedSettings: ThemeSettings = defaultThemeSettings;
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => { subscribers.add(listener); return () => { subscribers.delete(listener); }; };

/** The organization's settings that are on the page now; the shell reads the name and the icon from it. */
export function useThemeSettings(): ThemeSettings {
  return useSyncExternalStore(subscribe, () => appliedSettings, () => defaultThemeSettings);
}

/** The colour mode the organization chose as the default; a person's own choice (the header menu) wins over it. */
export function getOrganizationDefaultMode(): LookColorMode {
  return appliedSettings.colorMode ?? 'system';
}

/**
 * What the organisation really customised, per CSS variable, for one theme: a value to write, or `null` = leave it to the
 * stylesheet (light or dark tokens). In the dark theme the brand colour is lightened so it stays readable; the high-contrast
 * theme owns every colour, so no organisation colour may weaken its contrast (PR 578).
 */
export function themeVariablesFor(settings: ThemeSettings, theme: 'light' | 'dark' | 'contrast'): Array<[string, string | null]> {
  const dark = theme === 'dark';
  const contrast = theme === 'contrast';

  return (Object.entries(themeVariables) as Array<[CssThemeKey, string]>).map(([key, variable]): [string, string | null] => {
    const value = settings[key];

    if (contrast || isDefaultValue(key, value) || (dark && lightOnlyKeys.has(key))) return [variable, null];
    if (dark && key === 'colorPrimary') return [variable, `color-mix(in srgb, ${value} 60%, white)`];
    if (dark && key === 'colorPrimaryHover') return [variable, `color-mix(in srgb, ${value} 45%, white)`];

    return [variable, value];
  });
}

/**
 * PR 587: the organisation colours as an inline style for one element, so a preview frame can show the other theme
 * (light or dark) without changing the theme of the page or the user's setting.
 */
export function themeStyleFor(theme: 'light' | 'dark'): Record<string, string> {
  return Object.fromEntries(themeVariablesFor(appliedSettings, theme).filter((entry): entry is [string, string] => entry[1] !== null));
}

/**
 * Writes only what the organisation really customised as inline variables. Everything left at its default is removed,
 * so the stylesheet (light or dark tokens) decides.
 */
export function applyThemeSettings(settings: ThemeSettings) {
  appliedSettings = settings;

  if (typeof document === 'undefined') {
    return;
  }

  const root = document.documentElement;

  if (settings.density && settings.density !== 'normal') root.dataset['density'] = settings.density;
  else delete root.dataset['density'];
  if (settings.fontSize && settings.fontSize !== 'normal') root.dataset['fs'] = settings.fontSize;
  else delete root.dataset['fs'];
  subscribers.forEach((listener) => listener());
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('lms-theme-settings'));
  const theme = root.dataset.theme === 'dark' ? 'dark' : root.dataset.theme === 'contrast' ? 'contrast' : 'light';

  themeVariablesFor(settings, theme).forEach(([variable, value]) => {
    if (value === null) root.style.removeProperty(variable);
    else root.style.setProperty(variable, value);
  });
}

/** Re-applies the last organisation theme, e.g. after the light/dark/contrast mode changed. */
export function reapplyThemeSettings() {
  applyThemeSettings(appliedSettings);
}

export function getStoredThemeSettings() {
  if (typeof localStorage === 'undefined') {
    return defaultThemeSettings;
  }

  const storedTheme = localStorage.getItem(storageKey);

  if (!storedTheme) {
    return defaultThemeSettings;
  }

  try {
    return normalizeThemeSettings(JSON.parse(storedTheme));
  } catch {
    return defaultThemeSettings;
  }
}

export function saveThemeSettings(settings: ThemeSettings) {
  localStorage.setItem(storageKey, JSON.stringify(settings));
  applyThemeSettings(settings);
}

export function resetThemeSettings() {
  localStorage.removeItem(storageKey);
  applyThemeSettings(defaultThemeSettings);
}

type OrganizationThemeResponse = { themeSettings: unknown };

export async function fetchOrganizationThemeSettings(organizationId: string): Promise<ThemeSettings> {
  const response = await apiRequest<OrganizationThemeResponse>(`/organizations/${organizationId}/theme`);

  return normalizeThemeSettings(response.themeSettings);
}

export async function saveOrganizationThemeSettings(organizationId: string, settings: ThemeSettings): Promise<ThemeSettings> {
  const response = await apiRequest<OrganizationThemeResponse>(`/organizations/${organizationId}/theme`, {
    method: 'PATCH',
    body: JSON.stringify(settings),
  });
  const saved = normalizeThemeSettings(response.themeSettings);

  saveThemeSettings(saved);

  return saved;
}

export async function uploadOrganizationThemeLogo(organizationId: string, file: File): Promise<ThemeSettings> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiRequest<OrganizationThemeResponse>(`/organizations/${organizationId}/logo`, {
    method: 'POST',
    body: formData,
  });
  const saved = normalizeThemeSettings(response.themeSettings);

  saveThemeSettings(saved);

  return saved;
}

export async function resetOrganizationThemeSettings(organizationId: string): Promise<ThemeSettings> {
  await apiRequest(`/organizations/${organizationId}/theme`, { method: 'DELETE' });
  resetThemeSettings();

  return defaultThemeSettings;
}

let lastSyncedOrganizationId: string | null = null;

/**
 * Reconciles the cached (instant-on-boot) theme with the organization's saved
 * theme from the server. Deduped per organizationId so repeated calls (e.g. on
 * every protected-route navigation) don't re-fetch. Swallows errors — a stale
 * or default local theme is an acceptable fallback if the request fails.
 */
export async function syncOrganizationTheme(organizationId: string): Promise<void> {
  if (lastSyncedOrganizationId === organizationId) {
    return;
  }

  lastSyncedOrganizationId = organizationId;

  try {
    const settings = await fetchOrganizationThemeSettings(organizationId);

    saveThemeSettings(settings);
  } catch {
    lastSyncedOrganizationId = null;
  }
}
