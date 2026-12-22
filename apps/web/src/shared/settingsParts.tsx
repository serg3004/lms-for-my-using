import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Stage 27.19 and 27.20: the pieces of the settings screens that look the same everywhere (slider, switch, card, the bar that saves). */
export function SettingsSlider({ id, label, min, max, value, unit, hint, never, onChange }: { id: string; label: string; min: number; max: number; value: number; unit?: string; hint?: string; never?: string; onChange: (value: number) => void }) {
  return (
    <div className="pp-slider">
      <label htmlFor={id}>{label}</label>
      <div className="pp-slider__row">
        <input id={id} max={max} min={min} onChange={(event) => onChange(Number(event.target.value))} type="range" value={value} />
        <output htmlFor={id}>{value === 0 && never ? never : `${value}${unit ? ` ${unit}` : ''}`}</output>
      </div>
      {hint ? <small className="rp-muted">{hint}</small> : null}
    </div>
  );
}

export function SettingsToggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="pp-toggle" htmlFor={id}>
      <input checked={checked} className="admin-switch" id={id} onChange={(event) => onChange(event.target.checked)} role="switch" type="checkbox" />
      <span>{label}{hint ? <small className="rp-muted">{hint}</small> : null}</span>
    </label>
  );
}

export function SettingsCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="admin-card pp-card">
      <h2>{title}</h2>
      {subtitle ? <p className="rp-muted">{subtitle}</p> : null}
      {children}
    </section>
  );
}


/** The bar at the bottom of a settings screen: what is the state, cancel, save. */
export function SaveBar({ dirty, busy, message, onCancel, onSave, disabled }: { dirty: boolean; busy: boolean; message?: string | undefined; onCancel: () => void; onSave: () => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('saveBar.label')} className="pp-savebar" role="group">
      <span role="status">{message ?? (dirty ? t('saveBar.unsaved') : t('saveBar.saved'))}</span>
      <button className="admin-btn admin-btn--secondary" disabled={!dirty || busy} onClick={onCancel} type="button">{t('saveBar.cancel')}</button>
      <button className="admin-btn admin-btn--primary" disabled={!dirty || busy || disabled} onClick={onSave} type="button">{busy ? t('saveBar.saving') : t('saveBar.save')}</button>
    </div>
  );
}
