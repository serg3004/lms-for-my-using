import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { TFunction } from 'i18next';

import { getOrganization } from '../../shared/api/organizations.js';
import { createWorkplace, updateWorkplace, WORKPLACE_KINDS, workplaceLink, type Workplace, type WorkplaceKind } from '../../shared/api/workplaces.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { useOptionalSession } from '../../shared/session.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { PointFields } from './PointFields.js';
import { useOpenByCode } from './useOpenByCode.js';
import { useWorkplaceChoices } from './useWorkplaceTargets.js';
import { draftOf, draftProblemText, readDraft, type WorkplaceDraft } from './workplaceForm.js';
import { WorkplaceQr } from './WorkplaceQr.js';

const KIND_FALLBACK: Record<WorkplaceKind, string> = { checklist: 'Checklist', course: 'Course', material: 'Material', longread: 'Instruction (longread)' };
export const kindLabel = (t: TFunction, kind: WorkplaceKind) => t(`admin.workplaces.kind.${kind}`, KIND_FALLBACK[kind]);
const OPEN_FALLBACK: Record<WorkplaceKind, string> = { checklist: 'Start the check', course: 'Open the course', material: 'Open the material', longread: 'Open the instruction' };
export const openLabel = (t: TFunction, kind: WorkplaceKind) => t(`admin.workplaces.open.${kind}`, OPEN_FALLBACK[kind]);
const KIND_ICON = { checklist: 'check', course: 'book', material: 'file', longread: 'file' } as const;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="ds-lbl"><span>{label}</span>{children}</label>;
}

/** The draft of the window: what is chosen, whether it can be saved, and the saving. */
function useWorkplaceForm(workplace: Workplace | null, onSaved: () => void) {
  const { t } = useTranslation();
  const choices = useWorkplaceChoices({ unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.workplaces.choicesError', 'Unable to load the lists.') });
  const [draft, setDraft] = useState(() => draftOf(workplace));
  const change = (patch: Partial<WorkplaceDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const [pointOpen, setPointOpen] = useState(workplace !== null && workplace.latitude !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const departments = choices.state.status === 'loaded' ? choices.state.data.departments : [];
  const targets = choices.state.status === 'loaded' ? choices.state.data.targets[draft.kind] : [];
  const department = draft.departmentId ?? departments[0]?.id ?? '';
  // The object follows the kind: a choice that does not belong to the new kind falls back to the first object.
  const effectiveTarget = targets.some((item) => item.id === draft.targetId) ? draft.targetId : targets[0]?.id ?? '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const read = readDraft({ ...draft, departmentId: department, targetId: effectiveTarget });
    if ('problem' in read) {
      if (read.problem === 'point' || read.problem === 'mapOnly') setPointOpen(true);
      setError(draftProblemText(t, read.problem));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (workplace) await updateWorkplace(workplace.id, read.input); else await createWorkplace(read.input);
      onSaved();
    } catch {
      setError(t('admin.workplaces.saveError', 'Unable to save the code. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return { choices, draft, change, pointOpen, setPointOpen, error, setError, busy, lists: { departments, targets, department, effectiveTarget }, submit };
}

type Lists = ReturnType<typeof useWorkplaceForm>['lists'];

function WorkplaceFields({ draft, choices, lists: { departments, targets, department, effectiveTarget }, onChange }: {
  draft: WorkplaceDraft; choices: ReturnType<typeof useWorkplaceChoices>['state']; lists: Lists; onChange: (patch: Partial<WorkplaceDraft>) => void;
}) {
  const { t } = useTranslation();
  const emptyTargets = choices.status === 'loading' ? t('admin.workplaces.loadingChoices', 'Loading the lists...') : t('admin.workplaces.noTargets', 'Nothing to choose yet');
  return (
    <>
    <Field label={t('admin.workplaces.fieldName', 'Name of the workplace')}>
      <input className="lr-input" maxLength={120} onChange={(event) => onChange({ name: event.target.value })} placeholder={t('admin.workplaces.namePlaceholder', 'For example, Checkout 2')} type="text" value={draft.name} />
    </Field>
    <Field label={t('admin.workplaces.fieldDepartment', 'Department')}>
      <select className="lr-input" onChange={(event) => onChange({ departmentId: event.target.value })} value={department}>
        <option value="">{t('admin.workplaces.noDepartment', 'Not set')}</option>
        {departments.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </Field>
    <Field label={t('admin.workplaces.fieldKind', 'What opens')}>
      <select className="lr-input" onChange={(event) => onChange({ kind: event.target.value as WorkplaceKind })} value={draft.kind}>
        {WORKPLACE_KINDS.map((item) => <option key={item} value={item}>{kindLabel(t, item)}</option>)}
      </select>
    </Field>
    <Field label={t('admin.workplaces.fieldTarget', 'Object')}>
      <select className="lr-input" disabled={targets.length === 0} onChange={(event) => onChange({ targetId: event.target.value })} value={effectiveTarget}>
        {targets.length === 0 ? <option value="">{emptyTargets}</option> : null}
        {targets.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </Field>
    </>
  );
}

export function WorkplaceDialog({ workplace, onClose, onSaved }: { workplace: Workplace | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const { choices, draft, change, pointOpen, setPointOpen, error, setError, busy, lists, submit } = useWorkplaceForm(workplace, onSaved);

  const pointTitle = t('admin.workplaces.pointTitle', 'Place on the map (optional)');
  const footer = (
    <>
      <button aria-expanded={pointOpen} aria-label={pointTitle} className="ds-window__close wp-pin" onClick={() => setPointOpen((value) => !value)} title={pointTitle} type="button"><LineIcon name="map" size={18} /></button>
      <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
      <Button aria-busy={busy || undefined} disabled={busy} form={formId} type="submit">{t('admin.workplaces.save', 'Save')}</Button>
    </>
  );
  const loadProblem = 'message' in choices.state ? choices.state.message : null;

  return (
    <WindowFrame footer={footer} onClose={onClose} open title={workplace ? t('admin.workplaces.editTitle', 'Edit the code') : t('admin.workplaces.newTitle', 'New workplace code')}>
      <form id={formId} noValidate onSubmit={(event) => void submit(event)}>
        <WorkplaceFields choices={choices.state} draft={draft} lists={lists} onChange={change} />
        {pointOpen ? <PointFields draft={draft} onChange={change} onProblem={setError} title={pointTitle} /> : null}
        {loadProblem ? <p className="rp-note rp-note--error" role="alert">{loadProblem}</p> : null}
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
      </form>
    </WindowFrame>
  );
}

function useOrganizationName() {
  const organizationId = useOptionalSession()?.currentUser?.organizationId;
  const [name, setName] = useState('');
  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    getOrganization(organizationId).then((organization) => { if (alive) setName(organization.name); }).catch(() => { /* the preview goes without it */ });
    return () => { alive = false; };
  }, [organizationId]);
  return name;
}

/** «How the employee will see it»: the page the code opens, drawn as on a phone. Its button opens the object, as the employee's would. */
export function ScanPreviewDialog({ workplace, onClose }: { workplace: Workplace; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const organization = useOrganizationName();
  // The reference starts on the button of the phone, the thing to try.
  const openRef = useRef<HTMLButtonElement>(null);
  const { busy, error, startChecklist } = useOpenByCode();

  function open() {
    if (workplace.kind === 'checklist') { void startChecklist(workplace.targetId, workplace.token); return; }
    const page = { course: '/admin/courses?course=', material: '/admin/materials?open=', longread: '/learn/longreads/' }[workplace.kind];
    navigate(`${page}${encodeURIComponent(workplace.targetId)}`);
  }

  return (
    <WindowFrame className="wp-scan" footer={<Button onClick={onClose} type="button" variant="secondary">{t('common.close', 'Close')}</Button>} initialFocusRef={openRef} onClose={onClose} open title={t('admin.workplaces.scanTitle', 'How the employee sees it')}>
      <div className="wp-phn">
        <div className="wp-phone">
          <small>{organization}</small>
          <b>{workplace.name}</b>
          <span aria-hidden="true" className="wp-phone__icon"><LineIcon name={KIND_ICON[workplace.kind]} size={28} /></span>
          <span>{kindLabel(t, workplace.kind)}</span>
          <h3>{workplace.targetTitle ?? t('admin.workplaces.missing', 'The object was deleted')}</h3>
          <Button aria-busy={busy || undefined} disabled={busy || workplace.targetTitle === null} onClick={open} ref={openRef} type="button">{openLabel(t, workplace.kind)}</Button>
        </div>
      </div>
      <p className="lr-msg">{t('admin.workplaces.scanHint', 'The employee points the camera at the code and the right screen opens at once. There is no need to go to the section by hand.')}</p>
      {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
    </WindowFrame>
  );
}

/** All the codes on one sheet; the browser's own print or «Save as PDF» does the rest. */
export function PrintSheetDialog({ workplaces, onClose }: { workplaces: Workplace[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null);
  async function copy() {
    try { await navigator.clipboard.writeText(workplaces.map((item) => `${item.name}: ${workplaceLink(item.token)}`).join('\n')); setCopied('ok'); } catch { setCopied('error'); }
  }
  const printLabel = t('admin.workplaces.print', 'Print');
  return (
    <WindowFrame
      className="wp-sheet"
      footer={(
        <>
          <Button disabled={workplaces.length === 0} onClick={() => { void copy(); }} type="button" variant="secondary">{t('admin.workplaces.copyLinks', 'Copy links')}</Button>
          <Button onClick={onClose} type="button">{t('common.close', 'Close')}</Button>
        </>
      )}
      headerActions={<button aria-label={printLabel} className="ds-window__close" disabled={workplaces.length === 0} onClick={() => window.print()} title={printLabel} type="button"><LineIcon name="print" size={18} /></button>}
      onClose={onClose}
      open
      title={t('admin.workplaces.printTitle', 'Sheet for printing')}
      wide
    >
      <p className="lr-msg wp-sheet__hint">{t('admin.workplaces.printHint', 'All the codes on one sheet. Save the page as PDF in the browser and print it.')}</p>
      {workplaces.length === 0 ? <p className="lr-empty-s">{t('admin.workplaces.printEmpty', 'There are no codes yet.')}</p> : null}
      <div className="wp-sheet__grid">
        {workplaces.map((item) => (
          <div className="wp-sheet__item" key={item.id}>
            <WorkplaceQr label={t('admin.workplaces.qrLabel', 'QR code: {{name}}', { name: item.name })} size={130} workplace={item} />
            <b>{item.name}</b>
            <small>{kindLabel(t, item.kind)}: {item.targetTitle ?? '—'}</small>
          </div>
        ))}
      </div>
      {copied ? <p className={`rp-note rp-note--${copied === 'ok' ? 'ok' : 'error'}`} role="status">{copied === 'ok' ? t('admin.workplaces.copied', 'Links copied.') : t('admin.workplaces.copyError', 'Unable to copy the links.')}</p> : null}
    </WindowFrame>
  );
}
