import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

const sizes = [100, 125, 150, 175, 200];
const spacings = [1.65, 1.8, 2];
const widths = [48, 68, 88];
const defaults = { size: 100, spacing: 1.65, width: 68, easyFont: false, contrast: false };
type Preferences = typeof defaults & { slides?: boolean; chapterReward?: boolean };

function load(key?: string): Preferences {
  if (!key) return defaults;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!saved) return defaults;
    return {
      size: sizes.includes(saved.size) ? saved.size : defaults.size,
      spacing: spacings.includes(saved.spacing) ? saved.spacing : defaults.spacing,
      width: widths.includes(saved.width) ? saved.width : defaults.width,
      easyFont: saved.easyFont === true,
      contrast: saved.contrast === true,
      slides: typeof saved.slides === 'boolean' ? saved.slides : undefined,
      chapterReward: typeof saved.chapterReward === 'boolean' ? saved.chapterReward : undefined,
    };
  } catch { return defaults; }
}

export function useReadingPreferences(userId?: string) {
  const key = userId ? `longread-reading:${userId}` : undefined;
  const [local, setLocal] = useState(() => ({ key, value: load(key) }));
  const preferences = local.key === key ? local.value : load(key);
  function update(patch: Partial<Preferences>) {
    const value = { ...preferences, ...patch };
    setLocal({ key, value });
    if (key) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Browser storage can be disabled. */ }
    }
  }
  return { preferences, update };
}

export function readingStyles(preferences: Preferences) {
  return {
    '--lr-reading-zoom': preferences.size / 100,
    '--lr-line-height': preferences.spacing,
    '--lr-reading-width': `${preferences.width}ch`,
    ...(preferences.easyFont && {
      '--lr-body': 'Verdana, system-ui, sans-serif',
      '--lr-heading': 'var(--lr-body)',
      letterSpacing: '.025em',
    }),
  } as CSSProperties;
}

export function ReadingPreferences({ preferences, update, slides, chapterReward }: ReturnType<typeof useReadingPreferences> & { slides: boolean; chapterReward: boolean }) {
  const { t } = useTranslation();
  return <details className="lr-reading-preferences">
    <summary className="lr-reader-summary">{t('longreadAccessibility.preferences')}</summary>
    <label>{t('longreadAccessibility.textSize')}
      <select value={preferences.size} onChange={(event) => update({ size: Number(event.target.value) })}>
        {sizes.map((size) => <option key={size} value={size}>{size}%</option>)}
      </select>
    </label>
    <label>{t('longreadAccessibility.lineSpacing')}
      <select value={preferences.spacing} onChange={(event) => update({ spacing: Number(event.target.value) })}>
        {spacings.map((spacing) => <option key={spacing} value={spacing}>{spacing}</option>)}
      </select>
    </label>
    <label>{t('longreadAccessibility.lineWidth')}
      <select value={preferences.width} onChange={(event) => update({ width: Number(event.target.value) })}>
        {widths.map((width) => <option key={width} value={width}>{t(`longreadAccessibility.width${width}`)}</option>)}
      </select>
    </label>
    <label><input type="checkbox" checked={preferences.easyFont}
      onChange={(event) => update({ easyFont: event.target.checked })} /> {t('longreadAccessibility.easyFont')}</label>
    <label><input type="checkbox" checked={preferences.contrast}
      onChange={(event) => update({ contrast: event.target.checked })} /> {t('longreadAccessibility.highContrast')}</label>
    <label><input type="checkbox" checked={slides}
      onChange={(event) => update({ slides: event.target.checked })} /> {t('longreadPresentation.slides')}</label>
    <label><input type="checkbox" checked={chapterReward}
      onChange={(event) => update({ chapterReward: event.target.checked })} /> {t('longreadPresentation.reward')}</label>
  </details>;
}
