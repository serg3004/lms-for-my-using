import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { setGeoRules, type GeoPolicy, type GeoRules } from '../../shared/api/workplaces.js';
import { Button, Dialog } from '../../shared/ui.js';

const POLICIES: GeoPolicy[] = ['off', 'optional', 'required'];
const POLICY_FALLBACK: Record<GeoPolicy, string> = { off: 'Do not remember the place', optional: 'Remember the place if the phone allows', required: 'Require the place: the check cannot be sent without it' };

export function GeoRulesDialog({ rules, onClose, onSaved }: { rules: GeoRules; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [policy, setPolicy] = useState<GeoPolicy>(rules.policy);
  const [radius, setRadius] = useState(String(rules.radiusMeters));
  const [photo, setPhoto] = useState(rules.requirePhoto);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const meters = Number(radius);
    if (!Number.isInteger(meters) || meters < 10 || meters > 5000) { setError(t('admin.geoMap.rules.radiusError', 'Enter a whole number of metres from 10 to 5000.')); return; }
    setBusy(true);
    setError(null);
    try {
      await setGeoRules({ policy, radiusMeters: meters, requirePhoto: photo });
      onSaved();
    } catch {
      setError(t('admin.geoMap.rules.saveError', 'Unable to save the rules. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <form className="rp-form" noValidate onSubmit={(event) => void submit(event)}>
        <h2 id={`${id}-title`}>{t('admin.geoMap.rules.title', 'Geolocation rules')}</h2>
        <label className="rp-field">
          <span>{t('admin.geoMap.rules.policy', 'Place of a check')}</span>
          <select onChange={(event) => setPolicy(event.target.value as GeoPolicy)} value={policy}>
            {POLICIES.map((item) => <option key={item} value={item}>{t(`admin.geoMap.rules.policies.${item}`, POLICY_FALLBACK[item])}</option>)}
          </select>
          <span className="rp-muted">{t('admin.geoMap.rules.policyHint', 'The place comes from the phone of the person who conducts the check. «Require the place» means the check cannot be sent without it; in the other modes a refusal is only noted in the report.')}</span>
        </label>
        <label className="rp-field">
          <span>{t('admin.geoMap.rules.radius', 'Allowed distance from the workplace, m')}</span>
          <input inputMode="numeric" max={5000} min={10} onChange={(event) => setRadius(event.target.value)} type="number" value={radius} />
          <span className="rp-muted">{t('admin.geoMap.rules.radiusHint', 'A check made farther than this is marked red on the map.')}</span>
        </label>
        <label className="rp-check">
          <input checked={photo} onChange={(event) => setPhoto(event.target.checked)} type="checkbox" />
          <span>{t('admin.geoMap.rules.photo', 'Ask for a photo on the spot')}</span>
        </label>
        <span className="rp-muted">{t('admin.geoMap.rules.photoHint', 'A check cannot be sent until at least one photo is attached to it.')}</span>
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
        <div className="rp-dialog-actions">
          <Button onClick={onClose} type="button" variant="ghost">{t('common.cancel', 'Cancel')}</Button>
          <Button aria-busy={busy || undefined} disabled={busy} type="submit">{t('admin.geoMap.rules.save', 'Save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
