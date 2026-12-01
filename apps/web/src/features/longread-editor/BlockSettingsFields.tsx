import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { BLOCK_ALIGNMENT, BLOCK_BACKGROUNDS, BLOCK_SPACING, BLOCK_WIDTHS, type LongreadBlockSettings } from '@lms/shared/longread-theme';

type Settings = LongreadBlockSettings;
type Choice = 'background' | 'paddingTop' | 'paddingBottom' | 'width' | 'align';

export function BlockSettingsFields({ value = {}, onChange }: { value?: Settings; onChange: (value: Settings) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const choice = <K extends Choice>(key: K, options: readonly NonNullable<Settings[K]>[]) => (
    <div><label htmlFor={`${id}-${key}`}>{t(`longreadBlockSettings.${key}`)}</label>
      <select id={`${id}-${key}`} value={value[key] ?? ''} onChange={(event) => onChange({ ...value, [key]: event.target.value || undefined })}>
        <option value="">{t('longreadBlockSettings.default')}</option>
        {options.map((option) => <option key={option} value={option}>{t(`longreadBlockSettings.${option}`)}</option>)}
      </select>
    </div>
  );
  return <>
    {choice('background', BLOCK_BACKGROUNDS)}
    {value.background && <label>{t('longreadBlockSettings.backgroundOpacity', { percent: value.backgroundOpacity ?? 100 })}
      <input type="range" min={0} max={100} step={5} value={value.backgroundOpacity ?? 100}
        onChange={(event) => onChange({ ...value, backgroundOpacity: Number(event.target.value) })} />
    </label>}
    {choice('paddingTop', BLOCK_SPACING)}
    {choice('paddingBottom', BLOCK_SPACING)}
    {choice('width', BLOCK_WIDTHS)}
    {choice('align', BLOCK_ALIGNMENT)}
    {(['border', 'rounded', 'shadow'] as const).map((key) => <label key={key}>
      <input type="checkbox" checked={value[key] ?? false} onChange={(event) => onChange({ ...value, [key]: event.target.checked })} />
      {' '}{t(`longreadBlockSettings.${key}`)}
    </label>)}
  </>;
}
