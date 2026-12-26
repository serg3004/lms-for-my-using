import { useRef, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';

import { setGeoRules, type GeoRules } from '../../shared/api/workplaces.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

function Toggle({ on, title, hint, disabled, onChange, inputRef }: { on: boolean; title: string; hint: string; disabled: boolean; onChange: (on: boolean) => void; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <label className="an-toggle">
      <span className="an-switch">
        <input aria-label={title} checked={on} disabled={disabled} onChange={(event) => onChange(event.target.checked)} role="switch" ref={inputRef} type="checkbox" />
        <i aria-hidden="true" />
      </span>
      <span><b>{title}</b><small>{hint}</small></span>
    </label>
  );
}

type Props = { rules: GeoRules; readOnly?: boolean; onClose: () => void; onSaved: () => void };

/** «Правила геопозиции» (reference `dlg-geoset`); only an administrator changes them. */
export function GeoRulesDialog({ rules, readOnly = false, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const [record, setRecord] = useState(rules.policy !== 'off');
  const [photo, setPhoto] = useState(rules.requirePhoto);
  const [radius, setRadius] = useState(String(rules.radiusMeters));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // As in the reference, the window starts on the first switch, not in the number field.
  const first = useRef<HTMLInputElement>(null);

  async function done() {
    if (readOnly) { onClose(); return; }
    const meters = Number(radius);
    if (!Number.isInteger(meters) || meters < 10 || meters > 5000) { setError(t('admin.geoMap.rules.radiusError')); return; }
    setBusy(true);
    setError(null);
    // «Remember if the phone allows» stays as it was; switching the place on asks for it.
    const policy = !record ? 'off' : rules.policy === 'off' ? 'required' : rules.policy;
    try {
      await setGeoRules({ policy, radiusMeters: meters, requirePhoto: photo });
      onSaved();
    } catch {
      setError(t('admin.geoMap.rules.saveError'));
      setBusy(false);
    }
  }

  return (
    <WindowFrame footer={<Button disabled={busy} onClick={() => void done()} type="button">{t('admin.geoMap.rules.done')}</Button>} initialFocusRef={first} onClose={onClose} open title={t('admin.geoMap.rules.title')}>
      <div className="an-stack an-geo">
        <Toggle disabled={readOnly} hint={t('admin.geoMap.rules.recordHint')} inputRef={first} on={record} onChange={setRecord} title={t('admin.geoMap.rules.record')} />
        <Toggle disabled={readOnly} hint={t('admin.geoMap.rules.photoHint')} on={photo} onChange={setPhoto} title={t('admin.geoMap.rules.photo')} />
        <label className="an-field">
          <span>{t('admin.geoMap.rules.radius')}</span>
          <input disabled={readOnly} inputMode="numeric" max={5000} min={10} onChange={(event) => setRadius(event.target.value)} type="number" value={radius} />
        </label>
        <p>{t('admin.geoMap.rules.radiusHint')}</p>
        {error && <p className="an-error" role="alert">{error}</p>}
      </div>
    </WindowFrame>
  );
}
