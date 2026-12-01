import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_LONGREAD_MOTION, MOTION_EFFECTS, MOTION_SPEEDS, type LongreadMotion } from '@lms/shared/longread-theme';

const check = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, flexBasis: '100%' } as const;
/** PR 588: the «Анимации» part of the look panel: one switch for the whole longread, then the defaults. Off unless the author turns it on. */
export function MotionFields({ value, onChange }: { value: LongreadMotion | undefined; onChange: (value: LongreadMotion) => void }) {
  const { t } = useTranslation();
  const id = useId(), current = value ?? DEFAULT_LONGREAD_MOTION;
  const set = (patch: Partial<LongreadMotion>) => onChange({ ...current, ...patch });
  return <fieldset className="lr-theme__row" style={{ border: 0, padding: 0, margin: 0 }}>
    <legend>{t('longreadMotion.title')}</legend>
    <label style={check}><input type="checkbox" checked={current.enabled} onChange={(event) => set({ enabled: event.target.checked })} /> {t('longreadMotion.enable')}</label>
    {current.enabled && <>
      <div><label htmlFor={`${id}-effect`}>{t('longreadMotion.effect')}</label>
        <select id={`${id}-effect`} value={current.effect} onChange={(event) => set({ effect: event.target.value as LongreadMotion['effect'] })}>
          {MOTION_EFFECTS.map((option) => <option key={option} value={option}>{t(`longreadMotion.effects.${option}`)}</option>)}
        </select></div>
      <div><label htmlFor={`${id}-speed`}>{t('longreadMotion.speed')}</label>
        <select id={`${id}-speed`} value={current.speed} onChange={(event) => set({ speed: event.target.value as LongreadMotion['speed'] })}>
          {MOTION_SPEEDS.map((option) => <option key={option} value={option}>{t(`longreadMotion.speeds.${option}`)}</option>)}
        </select></div>
      {(['parallax', 'progressBar', 'stickyTitle'] as const).map((key) => <label key={key} style={check}>
        <input type="checkbox" checked={current[key]} onChange={(event) => set({ [key]: event.target.checked })} /> {t(`longreadMotion.${key}`)}
      </label>)}
      <small>{t('longreadMotion.help')}</small>
    </>}
  </fieldset>;
}
