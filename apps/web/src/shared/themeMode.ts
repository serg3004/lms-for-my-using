import { getOrganizationDefaultMode, reapplyThemeSettings } from './theme.js';

/** PR 573, 578: light / dark / high contrast / follow the device. The choice lives in this browser only. */
export type ThemeMode = 'light' | 'dark' | 'contrast' | 'system';
/** The theme that is really on the page ("system" resolves to light or dark). */
export type AppliedTheme = 'light' | 'dark' | 'contrast';

const storageKey = 'lms.themeMode';
/** Order of the items in the theme menu; a new theme (PR 578) is added here. */
export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'contrast', 'system'];
const modes = THEME_MODES;

/** The person's own choice; without one, the default the organization set (stage 27.20), else the device. */
export function getStoredThemeMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(storageKey);

    return modes.includes(stored as ThemeMode) ? (stored as ThemeMode) : getOrganizationDefaultMode();
  } catch {
    return getOrganizationDefaultMode();
  }
}

function systemPrefersDark() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(mode: ThemeMode): AppliedTheme {
  return mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode;
}

export function applyThemeMode(mode: ThemeMode) {
  document.documentElement.setAttribute('data-theme', resolveTheme(mode));
  reapplyThemeSettings();
}

export function setThemeMode(mode: ThemeMode) {
  try {
    // "Same as the device" is a choice of its own once the organization has set another default.
    if (mode === 'system' && getOrganizationDefaultMode() === 'system') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, mode);
  } catch {
    // The choice then lasts until the page is closed; the page still works.
  }
  applyThemeMode(mode);
  window.dispatchEvent(new Event('lms-theme-mode'));
}

/** Called once on start: applies the saved mode and follows the system while the mode is "system". */
export function initThemeMode() {
  applyThemeMode(getStoredThemeMode());

  // The organization's default arrives after the sign-in: follow it unless the person has chosen their own.
  window.addEventListener('lms-theme-settings', () => {
    if (document.documentElement.getAttribute('data-theme') === resolveTheme(getStoredThemeMode())) return;
    applyThemeMode(getStoredThemeMode());
    window.dispatchEvent(new Event('lms-theme-mode'));
  });

  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getStoredThemeMode() === 'system') applyThemeMode('system');
    });
  }
}
