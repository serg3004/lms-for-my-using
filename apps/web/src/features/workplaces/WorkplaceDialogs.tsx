import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { downloadQrPng } from '../admin-checklists/publicQr.js';
import { createWorkplace, updateWorkplace, WORKPLACE_KINDS, workplaceLink, type Workplace, type WorkplaceKind } from '../../shared/api/workplaces.js';
import { Button, Dialog, PageState } from '../../shared/ui.js';
import { WorkplaceQr } from './WorkplaceQr.js';
import { useWorkplaceChoices } from './useWorkplaceTargets.js';

const KIND_FALLBACK: Record<WorkplaceKind, string> = { checklist: 'Checklist', course: 'Course', longread: 'Instruction (longread)' };
export const kindLabel = (t: TFunction, kind: WorkplaceKind) => t(`admin.workplaces.kind.${kind}`, KIND_FALLBACK[kind]);
const OPEN_FALLBACK: Record<WorkplaceKind, string> = { checklist: 'Start the check', course: 'Open the course', longread: 'Open the instruction' };
export const openLabel = (t: TFunction, kind: WorkplaceKind) => t(`admin.workplaces.open.${kind}`, OPEN_FALLBACK[kind]);

/** Reads a coordinate typed by a person; an empty box is «none», anything else must be a number inside its range. */
function readCoordinate(text: string, limit: number): { value: number | null; ok: boolean } {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return { value: null, ok: true };
  const value = Number(trimmed);
  return Number.isFinite(value) && Math.abs(value) <= limit ? { value, ok: true } : { value: null, ok: false };
}

export function WorkplaceDialog({ workplace, onClose, onSaved }: { workplace: Workplace | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const choices = useWorkplaceChoices({ unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.workplaces.choicesError', 'Unable to load the lists.') });
  const [name, setName] = useState(workplace?.name ?? '');
  const [departmentId, setDepartmentId] = useState(workplace?.departmentId ?? '');
  const [kind, setKind] = useState<WorkplaceKind>(workplace?.kind ?? 'checklist');
  const [targetId, setTargetId] = useState(workplace?.targetId ?? '');
  const [latitude, setLatitude] = useState(workplace?.latitude == null ? '' : String(workplace.latitude));
  const [longitude, setLongitude] = useState(workplace?.longitude == null ? '' : String(workplace.longitude));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const targets = choices.state.status === 'loaded' ? choices.state.data.targets[kind] : [];
  // The object follows the kind: a choice that does not belong to the new kind falls back to the first object.
  const effectiveTarget = targets.some((item) => item.id === targetId) ? targetId : targets[0]?.id ?? '';

  function here() {
    if (!navigator.geolocation) { setError(t('admin.workplaces.noGeolocation', 'This browser cannot tell where you are.')); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => { setLatitude(position.coords.latitude.toFixed(6)); setLongitude(position.coords.longitude.toFixed(6)); setError(null); },
      () => setError(t('admin.workplaces.geolocationDenied', 'Could not get your position. Allow the location or type the numbers.')),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const lat = readCoordinate(latitude, 90);
    const lng = readCoordinate(longitude, 180);
    if (name.trim() === '') { setError(t('admin.workplaces.nameError', 'Enter the name of the workplace.')); return; }
    if (effectiveTarget === '') { setError(t('admin.workplaces.targetError', 'Choose what the code opens.')); return; }
    if (!lat.ok || !lng.ok || (lat.value === null) !== (lng.value === null)) { setError(t('admin.workplaces.pointError', 'Type both numbers of the point, or leave both empty.')); return; }
    setBusy(true);
    setError(null);
    const input = { name: name.trim(), departmentId: departmentId || null, kind, targetId: effectiveTarget, latitude: lat.value, longitude: lng.value };
    try {
      if (workplace) await updateWorkplace(workplace.id, input); else await createWorkplace(input);
      onSaved();
    } catch {
      setError(t('admin.workplaces.saveError', 'Unable to save the code. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <form className="rp-form" noValidate onSubmit={(event) => void submit(event)}>
        <h2 id={`${id}-title`}>{workplace ? t('admin.workplaces.editTitle', 'Edit the code') : t('admin.workplaces.newTitle', 'New workplace code')}</h2>
        {choices.state.status === 'loading' ? <PageState message={t('admin.workplaces.loadingChoices', 'Loading the lists...')} variant="loading" /> : null}
        <label className="rp-field">
          <span>{t('admin.workplaces.fieldName', 'Name of the workplace')}</span>
          <input maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={t('admin.workplaces.namePlaceholder', 'For example, Checkout 2')} type="text" value={name} />
        </label>
        <label className="rp-field">
          <span>{t('admin.workplaces.fieldDepartment', 'Department')}</span>
          <select onChange={(event) => setDepartmentId(event.target.value)} value={departmentId}>
            <option value="">{t('admin.workplaces.noDepartment', 'Not set')}</option>
            {(choices.state.status === 'loaded' ? choices.state.data.departments : []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <label className="rp-field">
          <span>{t('admin.workplaces.fieldKind', 'What opens')}</span>
          <select onChange={(event) => setKind(event.target.value as WorkplaceKind)} value={kind}>
            {WORKPLACE_KINDS.map((item) => <option key={item} value={item}>{kindLabel(t, item)}</option>)}
          </select>
        </label>
        <label className="rp-field">
          <span>{t('admin.workplaces.fieldTarget', 'Object')}</span>
          <select disabled={targets.length === 0} onChange={(event) => setTargetId(event.target.value)} value={effectiveTarget}>
            {targets.length === 0 ? <option value="">{t('admin.workplaces.noTargets', 'Nothing to choose yet')}</option> : null}
            {targets.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <fieldset className="wp-point">
          <legend>{t('admin.workplaces.pointTitle', 'Place on the map (optional)')}</legend>
          <label className="rp-field">
            <span>{t('admin.workplaces.latitude', 'Latitude')}</span>
            <input inputMode="decimal" onChange={(event) => setLatitude(event.target.value)} placeholder="43.238949" type="text" value={latitude} />
          </label>
          <label className="rp-field">
            <span>{t('admin.workplaces.longitude', 'Longitude')}</span>
            <input inputMode="decimal" onChange={(event) => setLongitude(event.target.value)} placeholder="76.889709" type="text" value={longitude} />
          </label>
          <Button onClick={here} type="button" variant="secondary">{t('admin.workplaces.useMyPlace', 'Take my place')}</Button>
          <p className="rp-muted">{t('admin.workplaces.pointHint', 'With a point, the check map shows how far from this place a check was made.')}</p>
        </fieldset>
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
        <div className="rp-dialog-actions">
          <Button onClick={onClose} type="button" variant="ghost">{t('common.cancel', 'Cancel')}</Button>
          <Button aria-busy={busy || undefined} disabled={busy} type="submit">{t('admin.workplaces.save', 'Save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** «How the employee will see it»: the page the code opens, drawn as on a phone. */
export function ScanPreviewDialog({ workplace, onClose }: { workplace: Workplace; onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  async function download() {
    try { await downloadQrPng(workplaceLink(workplace.token), workplace.name); setError(null); } catch { setError(t('admin.workplaces.downloadError', 'Unable to create the picture.')); }
  }
  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <div className="rp-form">
        <h2 id={`${id}-title`}>{t('admin.workplaces.scanTitle', 'How the employee sees it')}</h2>
        <div className="wp-phone">
          <small>{workplace.departmentName ?? ''}</small>
          <b>{workplace.name}</b>
          <WorkplaceQr label={t('admin.workplaces.qrLabel', 'QR code: {{name}}', { name: workplace.name })} size={120} workplace={workplace} />
          <span>{kindLabel(t, workplace.kind)}</span>
          <h3>{workplace.targetTitle ?? t('admin.workplaces.missing', 'The object was deleted')}</h3>
          <span className="wp-phone__btn">{openLabel(t, workplace.kind)}</span>
        </div>
        <p className="rp-muted">{t('admin.workplaces.scanHint', 'The employee points the camera at the code and the right screen opens at once. After signing in, if needed.')}</p>
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
        <div className="rp-dialog-actions">
          <Button onClick={() => { void download(); }} type="button" variant="secondary">{t('admin.workplaces.download', 'Download PNG')}</Button>
          <Button onClick={onClose} type="button">{t('common.close', 'Close')}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** All the codes on one sheet; the browser's own print or «Save as PDF» does the rest. */
export function PrintSheetDialog({ workplaces, onClose }: { workplaces: Workplace[]; onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null);
  async function copy() {
    try { await navigator.clipboard.writeText(workplaces.map((item) => `${item.name}: ${workplaceLink(item.token)}`).join('\n')); setCopied('ok'); } catch { setCopied('error'); }
  }
  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <div className="rp-form wp-sheet">
        <h2 id={`${id}-title`}>{t('admin.workplaces.printTitle', 'Sheet for printing')}</h2>
        <p className="rp-muted no-print">{t('admin.workplaces.printHint', 'All the codes on one sheet. Press «Print» and choose a printer or «Save as PDF».')}</p>
        <div className="wp-sheet__grid" id="wp-print-area">
          {workplaces.map((item) => (
            <figure className="wp-sheet__item" key={item.id}>
              <WorkplaceQr label={t('admin.workplaces.qrLabel', 'QR code: {{name}}', { name: item.name })} workplace={item} />
              <figcaption><b>{item.name}</b><small>{kindLabel(t, item.kind)}: {item.targetTitle ?? '—'}</small></figcaption>
            </figure>
          ))}
        </div>
        {copied ? <p className={`no-print rp-note rp-note--${copied === 'ok' ? 'ok' : 'error'}`} role="status">{copied === 'ok' ? t('admin.workplaces.copied', 'Links copied.') : t('admin.workplaces.copyError', 'Unable to copy the links.')}</p> : null}
        <div className="rp-dialog-actions no-print">
          <Button onClick={() => { void copy(); }} type="button" variant="secondary">{t('admin.workplaces.copyLinks', 'Copy links')}</Button>
          <Button onClick={() => window.print()} type="button" variant="secondary">{t('admin.workplaces.print', 'Print')}</Button>
          <Button onClick={onClose} type="button">{t('common.close', 'Close')}</Button>
        </div>
      </div>
    </Dialog>
  );
}
