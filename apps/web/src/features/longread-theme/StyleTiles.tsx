import { useTranslation } from 'react-i18next';
import { DEFAULT_LONGREAD_THEME, type LongreadTheme } from '@lms/shared/longread-theme';
import { appliedPreset, chosenPreset, THEME_PRESETS } from './presets.js';

/** The ready-made styles as tiles that look like the longread they give. */
export function StyleTiles({ theme = DEFAULT_LONGREAD_THEME, onChange }: { theme?: LongreadTheme; onChange: (theme: LongreadTheme) => void }) {
  const { t } = useTranslation();
  return <div className="lr-tiles" role="group" aria-label={t('longreadTheme.presetsLabel')}>
    {THEME_PRESETS.map((preset) => <button key={preset.key} type="button" aria-pressed={chosenPreset(theme, preset)} aria-label={`${t('longreadTheme.presetsLabel')}: ${t(`longreadTheme.presets.${preset.key}`)}`}
      style={{ background: preset.accent }} onClick={() => onChange(appliedPreset(theme, preset))}>
      <b aria-hidden="true" data-font={preset.heading} />
      <span>{t(`longreadTheme.presets.${preset.key}`)}</span>
    </button>)}
  </div>;
}
