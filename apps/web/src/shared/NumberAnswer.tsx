import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Plan 28.11 (9): a criterion answered with a measured number (temperature); the limits decide whether it passes. */
export type Measure = { min?: number | null; max?: number | null; unit?: string | null; value: number | null; onSave: (value: number, within: boolean) => void };

export const withinLimits = (value: number, min?: number | null, max?: number | null) =>
  (min === null || min === undefined || value >= min) && (max === null || max === undefined || value <= max);

export function NumberAnswer({ label, measure, disabled }: { label: string; measure: Measure; disabled: boolean }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string>();
  const { min, max, unit, value, onSave } = measure;
  const text = draft ?? (value === null ? '' : String(value));
  const hasLimits = typeof min === 'number' || typeof max === 'number';
  const passes = value !== null && withinLimits(value, min, max);
  function save() {
    const typed = Number(text.replace(',', '.'));
    setDraft(undefined);
    if (text.trim() !== '' && Number.isFinite(typed) && typed !== value) onSave(typed, withinLimits(typed, min, max));
  }
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 12 }}>
    <input type="text" inputMode="decimal" aria-label={label} value={text} disabled={disabled} placeholder={t('checklists.number.value')}
      onChange={(event) => setDraft(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') save(); }}
      style={{ width: '9rem', minHeight: 44, fontSize: '1.125rem', fontWeight: 600 }} />
    {unit && <span aria-hidden="true">{unit}</span>}
    {hasLimits && <span className="admin-form__hint">{t('checklists.number.range', { from: min ?? '…', to: max ?? '…', unit: unit ?? '' })}</span>}
    {value !== null && hasLimits && <strong role="status" style={{ color: passes ? 'var(--color-success-text, inherit)' : 'var(--color-danger-text)' }}>
      {passes ? '✓ ' : '✕ '}{t(passes ? 'checklists.number.ok' : 'checklists.number.bad')}
    </strong>}
  </div>;
}
