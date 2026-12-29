import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { BLOCK_ALIGNMENT, BLOCK_BACKGROUNDS, BLOCK_SPACING, BLOCK_WIDTHS, MAX_MOTION_DELAY, MOTION_EFFECTS, MOTION_SPEEDS, type LongreadBlockSettings } from '@lms/shared/longread-theme';

type Settings = LongreadBlockSettings;
type Choice = 'background' | 'paddingTop' | 'paddingBottom' | 'width' | 'align';

export function BlockSettingsFields({ value = {}, onChange, motionOnly = false }: { value?: Settings; motionOnly?: boolean; onChange: (value: Settings) => void }) {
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
  // These are rarely needed, so they stay folded and the fields of the block itself are not buried under them.
  return <details className="lr-look"><summary>{t('longreadBlockSettings.title')}</summary>
    {!motionOnly && <>
    {choice('background', BLOCK_BACKGROUNDS)}
    {value.background && <label>{t('longreadBlockSettings.backgroundOpacity', { percent: value.backgroundOpacity ?? 100 })}
      <input type="range" min={0} max={100} step={5} value={value.backgroundOpacity ?? 100}
        onChange={(event) => onChange({ ...value, backgroundOpacity: Number(event.target.value) })} />
    </label>}
    {choice('paddingTop', BLOCK_SPACING)}
    {choice('paddingBottom', BLOCK_SPACING)}
    {choice('width', BLOCK_WIDTHS)}
    {choice('align', BLOCK_ALIGNMENT)}
    </>}
    <div><label htmlFor={`${id}-effect`}>{t('longreadBlockSettings.effect')}</label>
      <select id={`${id}-effect`} value={value.effect ?? ''} onChange={(event) => onChange({ ...value, effect: (event.target.value || undefined) as Settings['effect'] })}>
        <option value="">{t('longreadBlockSettings.default')}</option>
        {MOTION_EFFECTS.map((option) => <option key={option} value={option}>{t(`longreadMotion.effects.${option}`)}</option>)}
      </select></div>
    {value.effect && value.effect !== 'none' && <>
      <div><label htmlFor={`${id}-speed`}>{t('longreadMotion.speed')}</label>
        <select id={`${id}-speed`} value={value.speed ?? ''} onChange={(event) => onChange({ ...value, speed: (event.target.value || undefined) as Settings['speed'] })}>
          <option value="">{t('longreadBlockSettings.default')}</option>
          {MOTION_SPEEDS.map((option) => <option key={option} value={option}>{t(`longreadMotion.speeds.${option}`)}</option>)}
        </select></div>
      <label>{t('longreadBlockSettings.delay', { seconds: ((value.delay ?? 0) / 10).toFixed(1) })}
        <input type="range" min={0} max={MAX_MOTION_DELAY} step={1} value={value.delay ?? 0} onChange={(event) => onChange({ ...value, delay: Number(event.target.value) })} />
      </label>
    </>}
    {!motionOnly && (['border', 'rounded', 'shadow'] as const).map((key) => <label key={key}>
      <input type="checkbox" checked={value[key] ?? false} onChange={(event) => onChange({ ...value, [key]: event.target.checked })} />
      {' '}{t(`longreadBlockSettings.${key}`)}
    </label>)}
  </details>;
}
