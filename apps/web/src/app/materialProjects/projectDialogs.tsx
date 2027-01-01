import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { FOLDER_PALETTE, type FolderColor } from '@lms/shared/constants/folder-colors';
import {
  addProjectMember, deleteProject, listCandidates, removeProjectMember, setProjectMemberRole, updateProject,
  type ItemKind, type MemberCandidate, type MemberRole, type NewItem, type ProjectDetail, type RefType,
} from '../../shared/api/materialProjects.js';
import { listAssessments } from '../../shared/api/assessments.js';
import { listChecklists } from '../../shared/api/checklists.js';
import { listCourseSummaries } from '../../shared/api/courses.js';
import { listLongreads } from '../../shared/api/longreads.js';
import { listMaterialLibrary } from '../../shared/api/materialLibrary.js';
import { FolderGlyph } from '../../shared/folders/FolderTree.js';
import { Segmented, gradientOf } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { WindowFrame } from '../../shared/windowFrame.js';

/** Names are written «Surname Name»; the letters of the circle go «name, surname», as in the reference. */
export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).reverse().map((part) => part.slice(0, 1).toUpperCase()).join('');

const MEMBER_ROLES: readonly MemberRole[] = ['viewer', 'editor', 'assigner'];

/** The people of the project: the owner can change a role and remove a person; the others only see the roles. */
function MemberList({ project, owner, busy, onRole, onRemove }: { project: ProjectDetail; owner: boolean; busy: boolean; onRole: (userId: string, role: MemberRole) => void; onRemove: (userId: string) => void }) {
  const { t } = useTranslation();
  const roleName = (value: string) => t(`admin.mp.role.${value}`, value);
  return (
    <div className="lr-mem">
      {project.members.map((member) => (
        <div className="lr-mr" key={member.userId}>
          <span className="lr-av" style={{ background: gradientOf(member.userId) }}>{initialsOf(member.name)}</span>
          <div className="lr-mt"><b>{member.name}</b><small>{member.email}</small></div>
          {member.role === 'owner' || !owner ? <span className={member.role === 'owner' ? 'lr-mbadge lr-mbadge--pri' : 'lr-mbadge'}>{roleName(member.role)}</span> : (
            <>
              <select aria-label={t('admin.mp.roleOf', 'Role of {{name}}', { name: member.name })} className="lr-input" disabled={busy} onChange={(event) => onRole(member.userId, event.target.value as MemberRole)} value={member.role}>
                {MEMBER_ROLES.map((value) => <option key={value} value={value}>{roleName(value)}</option>)}
              </select>
              <button aria-label={t('admin.mp.removeMember', 'Remove {{name}}', { name: member.name })} className="ds-window__close" disabled={busy} onClick={() => onRemove(member.userId)} type="button"><LineIcon name="x" size={18} /></button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** One window with a name: a new project, a folder, a link or a record to rename (a folder also asks for a colour, a link for the address). */
export function NameDialog({ open, title, label, placeholder, note, submitLabel, initial = '', withUrl, withColor, onClose, onSubmit }: {
  open: boolean; title: string; label: string; placeholder?: string; note?: string; submitLabel: string; initial?: string; withUrl?: boolean; withColor?: boolean;
  onClose: () => void; onSubmit: (name: string, url: string, color: FolderColor) => Promise<void>;
}) {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial);
  const [url, setUrl] = useState('');
  const [color, setColor] = useState<FolderColor>('orange');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ids = useId();
  useEffect(() => { if (open) { setName(initial); setUrl(''); setColor('orange'); setProblem(null); } }, [open, initial]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try { await onSubmit(name.trim(), url.trim(), color); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} form={`${ids}-form`} type="submit" variant="primary"><LineIcon name="save" size={16} /> {submitLabel}</Button>
      </>}
      initialFocusRef={field} onClose={onClose} open={open} title={title}
    >
      <form id={`${ids}-form`} onSubmit={(event) => { void submit(event); }}>
        <div className="lr-field"><label htmlFor={`${ids}-name`}>{label}</label><input className="lr-input" id={`${ids}-name`} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={placeholder} ref={field} required value={name} /></div>
        {withUrl && <div className="lr-field"><label htmlFor={`${ids}-url`}>{t('learn.lm.urlLabel')}</label><input className="lr-input" id={`${ids}-url`} onChange={(event) => setUrl(event.target.value)} pattern="https?://.+" placeholder="https://" required type="url" value={url} /></div>}
        {withColor && <>
          <div className="lr-field">
            <span>{t('learn.folderColor')}</span>
            <div className="lr-fcols">
              {FOLDER_PALETTE.map((value) => <button aria-label={t(`admin.assessmentBuilder.folders.colors.${value}`)} aria-pressed={color === value} className={`lr-fcb folder-glyph--${value}`} key={value} onClick={() => setColor(value)} type="button" />)}
            </div>
          </div>
          <div className="lr-fprev"><FolderGlyph color={color} /><b>{name.trim() || t('learn.lm.folderPreview')}</b></div>
        </>}
        {note && <p className="lr-msg">{note}</p>}
        {problem && <p className="learner-quiz__submit-error" role="alert">{problem}</p>}
      </form>
    </WindowFrame>
  );
}

type Pick = { id: string; title: string; refType: RefType };
const PICK_ORDER: readonly RefType[] = ['course', 'material', 'assessment', 'checklist', 'longread'];
const KIND_OF: Record<RefType, ItemKind> = { course: 'course', material: 'material', assessment: 'test', checklist: 'checklist', longread: 'longread' };

/** «Добавить существующее»: the person ticks objects of the library and the project holds a link to each of them. */
export function PickerDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (inputs: NewItem[]) => Promise<void> }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Pick[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRows(null); setFailed(false); setChosen(new Set());
    // A section that is switched off for the organization (longreads) must not hide the others.
    void Promise.allSettled([listCourseSummaries({ pageSize: 100 }), listMaterialLibrary(), listAssessments(), listChecklists(), listLongreads({ perPage: 100 })]).then(([courses, materials, tests, checklists, longreads]) => {
      if (!alive) return;
      const got: Pick[] = [
        ...(courses.status === 'fulfilled' ? courses.value.items.map((row): Pick => ({ id: row.id, title: row.title, refType: 'course' })) : []),
        ...(materials.status === 'fulfilled' ? materials.value.filter((row) => row.status === 'active').map((row): Pick => ({ id: row.id, title: row.title, refType: 'material' })) : []),
        ...(tests.status === 'fulfilled' ? tests.value.map((row): Pick => ({ id: row.id, title: row.title, refType: 'assessment' })) : []),
        ...(checklists.status === 'fulfilled' ? checklists.value.map((row): Pick => ({ id: row.id, title: row.title, refType: 'checklist' })) : []),
        ...(longreads.status === 'fulfilled' ? longreads.value.items.map((row): Pick => ({ id: row.id, title: row.title, refType: 'longread' })) : []),
      ];
      if (got.length === 0 && [courses, materials, tests, checklists, longreads].every((result) => result.status === 'rejected')) setFailed(true);
      setRows(got);
    });
    return () => { alive = false; };
  }, [open]);

  const key = (row: Pick) => `${row.refType}:${row.id}`;
  const toggle = (row: Pick, on: boolean) => setChosen((current) => { const next = new Set(current); if (on) next.add(key(row)); else next.delete(key(row)); return next; });

  async function add() {
    if (!rows || busy) return;
    if (chosen.size === 0) { onClose(); return; }
    setBusy(true);
    try { await onPick(rows.filter((row) => chosen.has(key(row))).map((row) => ({ kind: KIND_OF[row.refType], title: row.title, refType: row.refType, refId: row.id }))); } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} onClick={() => { void add(); }} type="button" variant="primary"><LineIcon name="plus" size={16} /> {t('learn.lm.addChosen')}</Button>
      </>}
      onClose={onClose} open={open} title={t('admin.mp.addExisting', 'Add existing')} wide
    >
      <p className="lr-msg">{t('learn.lm.pickNote')}</p>
      {failed && <p className="learner-quiz__submit-error" role="alert">{t('admin.mp.pickerError', 'Unable to read the library.')}</p>}
      {rows === null && !failed && <p className="lr-empty-s">{t('admin.mp.loading', 'Loading...')}</p>}
      {rows !== null && rows.length === 0 && !failed && <p className="lr-empty-s">{t('admin.mp.pickerEmpty', 'Nothing found in the library.')}</p>}
      <div className="lr-pick">
        {PICK_ORDER.map((type) => {
          const group = (rows ?? []).filter((row) => row.refType === type);
          if (group.length === 0) return null;
          return (
            <section key={type}>
              <h4 className="lr-h4">{t(`learn.lm.pick.${type}`)}</h4>
              {group.map((row) => (
                <label className="lr-ck" key={key(row)}>
                  <input checked={chosen.has(key(row))} onChange={(event) => toggle(row, event.target.checked)} type="checkbox" />
                  <span>{row.title}</span>
                </label>
              ))}
            </section>
          );
        })}
      </div>
    </WindowFrame>
  );
}

/** «Управление проектом»: name, members with roles, access for the organization, deleting. Only the owner changes things. */
export function ManageDialog({ open, project, onClose, onChanged, onDeleted }: {
  open: boolean; project: ProjectDetail; onClose: () => void; onChanged: () => void; onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const owner = project.role === 'owner';
  const [name, setName] = useState(project.name);
  const [renaming, setRenaming] = useState(false);
  const [candidates, setCandidates] = useState<MemberCandidate[]>([]);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<MemberRole>('viewer');
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const employeeRef = useRef<HTMLSelectElement>(null);

  useEffect(() => { if (open) { setName(project.name); setRenaming(false); setProblem(null); } }, [open, project.name]);
  useEffect(() => {
    if (!open || !owner) return;
    const controller = new AbortController();
    void listCandidates('', controller.signal).then(setCandidates).catch(() => undefined);
    return () => controller.abort();
  }, [open, owner]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try { await action(); onChanged(); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); } finally { setBusy(false); }
  }

  const free = candidates.filter((person) => !project.members.some((member) => member.userId === person.id));
  const roleName = (value: string) => t(`admin.mp.role.${value}`, value);

  return (
    <WindowFrame
      footer={<>
        {owner && <Button disabled={busy} onClick={() => setConfirm(true)} type="button" variant="danger"><LineIcon name="trash" size={16} /> {t('admin.mp.deleteProject', 'Delete project')}</Button>}
        <Button onClick={onClose} type="button" variant="primary">{t('admin.mp.done', 'Done')}</Button>
      </>}
      {...(owner ? { initialFocusRef: employeeRef } : {})} onClose={onClose} open={open} title={t('admin.mp.manage', 'Project management')} wide
    >
      <div className="lr-field">
        <label htmlFor="mp-manage-name">{t('admin.mp.projectName', 'Project name')}</label>
        {renaming ? (
          <form className="lr-mrow" onSubmit={(event) => { event.preventDefault(); if (name.trim() && name.trim() !== project.name) void run(async () => { await updateProject(project.id, { name: name.trim() }); setRenaming(false); }); else setRenaming(false); }}>
            <input autoFocus className="lr-input" id="mp-manage-name" maxLength={120} onChange={(event) => setName(event.target.value)} value={name} />
            <Button disabled={busy || !name.trim()} size="sm" type="submit" variant="primary">{t('admin.mp.save', 'Save')}</Button>
          </form>
        ) : (
          <div className="lr-mrow"><b id="mp-manage-name">{project.name}</b>{owner && <Button onClick={() => setRenaming(true)} size="sm" type="button" variant="secondary"><LineIcon name="pen" size={15} /> {t('admin.mp.rename', 'Rename')}</Button>}</div>
        )}
      </div>
      <h4 className="lr-h4">{t('admin.mp.members', 'Project members')} <span className="lr-mbadge">{project.members.length}</span></h4>
      {owner && (
        <form className="lr-madd" onSubmit={(event) => { event.preventDefault(); if (userId) void run(async () => { await addProjectMember(project.id, userId, role); setUserId(''); }); }}>
          <select aria-label={t('admin.mp.employee', 'Employee')} className="lr-input" ref={employeeRef} onChange={(event) => setUserId(event.target.value)} value={userId}>
            <option value="">{t('learn.lm.chooseEmployee')}</option>
            {free.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <select aria-label={t('admin.mp.roleLabel', 'Role')} className="lr-input" onChange={(event) => setRole(event.target.value as MemberRole)} value={role}>
            {MEMBER_ROLES.map((value) => <option key={value} value={value}>{roleName(value)}</option>)}
          </select>
          <Button disabled={busy} type="submit" variant="secondary"><LineIcon name="plus" size={16} /> {t('admin.mp.add', 'Add')}</Button>
        </form>
      )}
      <MemberList busy={busy} onRemove={(userId) => { void run(() => removeProjectMember(project.id, userId)); }} onRole={(userId, next) => { void run(() => setProjectMemberRole(project.id, userId, next)); }} owner={owner} project={project} />
      <h4 className="lr-h4">{t('admin.mp.rights', 'Access rights')}</h4>
      <div className="lr-roles">
        {(['owner', 'editor', 'assigner', 'viewer'] as const).map((value) => <div key={value}><b>{roleName(value)}</b><small>{t(`admin.mp.roleHint.${value}`, value)}</small></div>)}
      </div>
      {owner && <>
        <h4 className="lr-h4">{t('admin.mp.orgAccess', 'For the whole organization')}</h4>
        <Segmented
          label={t('admin.mp.orgAccess', 'For the whole organization')}
          onChange={(value) => { if (value !== project.orgAccess) void run(() => updateProject(project.id, { orgAccess: value })); }}
          options={[{ value: 'none', label: t('admin.mp.orgNone', 'Members only') }, { value: 'view', label: t('admin.mp.orgView', 'Everyone can view') }]}
          value={project.orgAccess}
        />
      </>}
      {problem && <p className="learner-quiz__submit-error" role="alert">{problem}</p>}
      <ConfirmDialog busy={busy} cancelLabel={t('common.cancel', 'Cancel')} confirmLabel={t('admin.mp.deleteProject', 'Delete project')} danger
        message={t('admin.mp.deleteMessage', 'The project and its records will disappear from the list.')} onCancel={() => setConfirm(false)}
        onConfirm={() => { void run(async () => { await deleteProject(project.id); setConfirm(false); onDeleted(); }); }} open={confirm}
        title={t('admin.mp.deleteTitle', 'Delete the project?')} />
    </WindowFrame>
  );
}
