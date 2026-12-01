import { useCallback, useState } from 'react';

/** PR 587: the device frame and the theme of the author's preview. Both live only in this preview, for the browser session. */
export type PreviewDevice = 'desktop' | 'tablet' | 'phone';
export type PreviewTheme = 'light' | 'dark';
export const PREVIEW_DEVICES: readonly PreviewDevice[] = ['desktop', 'tablet', 'phone'];
export const PREVIEW_THEMES: readonly PreviewTheme[] = ['light', 'dark'];
/** The widths of the frames (the same 768 and 375 as before); a computer takes the window. */
export const PREVIEW_DEVICE_WIDTH: Record<PreviewDevice, string> = { desktop: '100%', tablet: '768px', phone: '375px' };
const STORAGE_KEY = 'lms.longreadPreview';

export type PreviewPrefs = { device: PreviewDevice; theme: PreviewTheme };

/** The theme the page itself shows, so the preview starts like the author's own screen. */
function pageTheme(): PreviewTheme {
  return typeof document !== 'undefined' && document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';
}

export function readPreviewPrefs(): PreviewPrefs {
  const fallback: PreviewPrefs = { device: 'desktop', theme: pageTheme() };
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<PreviewPrefs> | null;
    return {
      device: PREVIEW_DEVICES.includes(raw?.device as PreviewDevice) ? raw!.device! : fallback.device,
      theme: PREVIEW_THEMES.includes(raw?.theme as PreviewTheme) ? raw!.theme! : fallback.theme,
    };
  } catch { return fallback; }
}

/** The choice survives closing and reopening the preview for the rest of the session; the user's own theme setting is never touched. */
export function usePreviewPrefs() {
  const [prefs, setPrefs] = useState<PreviewPrefs>(readPreviewPrefs);
  const update = useCallback((patch: Partial<PreviewPrefs>) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* only a convenience */ }
      return next;
    });
  }, []);
  return { ...prefs, setDevice: (device: PreviewDevice) => update({ device }), setTheme: (theme: PreviewTheme) => update({ theme }) };
}
