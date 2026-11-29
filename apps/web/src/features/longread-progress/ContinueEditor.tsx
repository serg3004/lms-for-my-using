import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { CONTINUE_COLORS, continueContentSchema } from '@lms/shared/longread-progress';
export function ContinueEditor({ content, onChange }: { content: Record<string, unknown>; onChange: (content: Record<string, unknown>) => void }) {
  const { t } = useTranslation(), id = useId(); const value = { ...continueContentSchema.parse({}), ...content } as ReturnType<typeof continueContentSchema.parse>;
  /** An empty text or the default colour is not stored, so an untouched button stays exactly as it was before PR 555. */
  const set = (patch: Partial<typeof value>) => {
    const next: Record<string, unknown> = { ...value, ...patch };
    if (!next.label) delete next.label;
    if (!next.color || next.color === 'primary') delete next.color;
    onChange(next);
  };
  return <div>
    <p>{t('longreadProgress.editorHelp')}</p>
    <label htmlFor={`${id}-mode`}>{t('longreadProgress.mode')}</label>
    <select id={`${id}-mode`} value={String(value.mode)} onChange={(e) => set({ mode: e.target.value as typeof value.mode })}>{['free', 'answered', 'correct'].map((mode) => <option key={mode} value={mode}>{t(`longreadProgress.modes.${mode}`)}</option>)}</select>
    <label htmlFor={`${id}-time`}>{t('longreadProgress.minimumTime')}</label>
    <input id={`${id}-time`} type="number" min={0} max={86400} value={Number.isFinite(value.minViewSeconds) ? Number(value.minViewSeconds) : ''} onChange={(e) => set({ minViewSeconds: e.target.valueAsNumber })} />
    <label htmlFor={`${id}-label`}>{t('longreadProgress.buttonText')}</label>
    <input id={`${id}-label`} type="text" maxLength={60} placeholder={t('longreadProgress.continue')} value={value.label ?? ''} onChange={(e) => set({ label: e.target.value })} />
    <label htmlFor={`${id}-color`}>{t('longreadProgress.buttonColor')}</label>
    <select id={`${id}-color`} value={value.color ?? 'primary'} onChange={(e) => set({ color: e.target.value as typeof value.color })}>{CONTINUE_COLORS.map((color) => <option key={color} value={color}>{t(`longreadProgress.colors.${color}`)}</option>)}</select>
    <p><span className={`admin-btn admin-btn--${value.color ?? 'primary'}`} aria-hidden="true" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{value.label || t('longreadProgress.continue')}</span></p>
  </div>;
}
