import { useTranslation } from 'react-i18next';

import { Button } from '../../shared/ui.js';
import type { WorkplaceDraft } from './workplaceForm.js';

/** The place of a code on the check map: two numbers, «Take my place» and «only a point of the map». */
export function PointFields({ draft, title, onChange, onProblem }: {
  draft: WorkplaceDraft;
  title: string;
  onChange: (patch: Partial<WorkplaceDraft>) => void;
  onProblem: (message: string | null) => void;
}) {
  const { t } = useTranslation();

  function here() {
    if (!navigator.geolocation) { onProblem(t('admin.workplaces.noGeolocation', 'This browser cannot tell where you are.')); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => { onChange({ latitude: position.coords.latitude.toFixed(6), longitude: position.coords.longitude.toFixed(6) }); onProblem(null); },
      () => onProblem(t('admin.workplaces.geolocationDenied', 'Could not get your position. Allow the location or type the numbers.')),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <fieldset className="wp-point">
      <legend>{title}</legend>
      <label className="ds-lbl">
        <span>{t('admin.workplaces.latitude', 'Latitude')}</span>
        <input className="lr-input" inputMode="decimal" onChange={(event) => onChange({ latitude: event.target.value })} placeholder="43.238949" type="text" value={draft.latitude} />
      </label>
      <label className="ds-lbl">
        <span>{t('admin.workplaces.longitude', 'Longitude')}</span>
        <input className="lr-input" inputMode="decimal" onChange={(event) => onChange({ longitude: event.target.value })} placeholder="76.889709" type="text" value={draft.longitude} />
      </label>
      <Button onClick={here} type="button" variant="secondary">{t('admin.workplaces.useMyPlace', 'Take my place')}</Button>
      <p className="lr-msg">{t('admin.workplaces.pointHint', 'With a point, the check map shows how far from this place a check was made.')}</p>
      <label className="lr-ck"><input checked={draft.mapOnly} onChange={(event) => onChange({ mapOnly: event.target.checked })} type="checkbox" />{t('admin.workplaces.mapOnly', 'Only a point of the map, no QR code is needed')}</label>
    </fieldset>
  );
}
