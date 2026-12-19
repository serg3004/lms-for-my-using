import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  addProjectMember, deleteProject, listCandidates, removeProjectMember, setProjectMemberRole, updateProject,
  type MemberCandidate, type MemberRole, type NewItem, type ProjectDetail, type RefType,
} from '../../shared/api/materialProjects.js';
import { listAssessments } from '../../shared/api/assessments.js';
import { listChecklists } from '../../shared/api/checklists.js';
import { listCourseSummaries } from '../../shared/api/courses.js';
import { listLongreads } from '../../shared/api/longreads.js';
import { Button, ConfirmDialog, Dialog } from '../../shared/ui.js';

const MEMBER_ROLES: readonly MemberRole[] = ['viewer', 'editor', 'assigner'];

/** One line dialog: a name for a project, a folder or a record (a link also asks for the address). */
export function NameDialog({ open, title, label, initial = '', withUrl, onClose, onSubmit }: {
  open: boolean; title: string; label: string; initial?: string; withUrl?: boolean; onClose: () => void; onSubmit: (name: string, url: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial);
  const [url, setUrl] = useState('https://');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { if (open) { setName(initial); setUrl('https://'); setProblem(null); } }, [open, initial]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try { await onSubmit(name.trim(), url.trim()); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); } finally { setBusy(false); }
  }

  return (
    <Dialog initialFocusRef={field} labelledBy={id} onClose={onClose} open={open}>
      <form onSubmit={(event) => { void submit(event); }}>
        <h2 id={id}>{title}</h2>
        <label className="rp-field">{label}<input maxLength={120} onChange={(event) => setName(event.target.value)} ref={field} required value={name} /></label>
        {withUrl && <label className="rp-field">{t('admin.mp.url', 'Link address')}<input onChange={(event) => setUrl(event.target.value)} pattern="https?://.+" required type="url" value={url} /></label>}
        {problem && <p role="alert">{problem}</p>}
        <div className="ds-dialog__actions">
          <button className="ds-button ds-button--secondary ds-button--md" onClick={onClose} type="button">{t('common.cancel', 'Cancel')}</button>
          <Button disabled={busy || !name.trim()} type="submit">{t('admin.mp.save', 'Save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

type Pick = { id: string; title: string; refType: RefType };

/** «Добавить существующее»: the person picks an object of the library and the project holds a link to it. */
export function PickerDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (input: NewItem) => Promise<void> }) {
  const { t } = useTranslation();
  const id = useId();
  const [rows, setRows] = useState<Pick[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRows(null); setFailed(false); setSearch('');
    // A section that is switched off for the organization (longreads) must not hide the others.
    void Promise.allSettled([listCourseSummaries({ pageSize: 100 }), listAssessments(), listChecklists(), listLongreads({ perPage: 100 })]).then(([courses, tests, checklists, longreads]) => {
      if (!alive) return;
      const got: Pick[] = [
        ...(courses.status === 'fulfilled' ? courses.value.items.map((row): Pick => ({ id: row.id, title: row.title, refType: 'course' })) : []),
        ...(tests.status === 'fulfilled' ? tests.value.map((row): Pick => ({ id: row.id, title: row.title, refType: 'assessment' })) : []),
        ...(checklists.status === 'fulfilled' ? checklists.value.map((row): Pick => ({ id: row.id, title: row.title, refType: 'checklist' })) : []),
        ...(longreads.status === 'fulfilled' ? longreads.value.items.map((row): Pick => ({ id: row.id, title: row.title, refType: 'longread' })) : []),
      ];
      if (got.length === 0 && [courses, tests, checklists, longreads].every((result) => result.status === 'rejected')) setFailed(true);
      setRows(got);
    });
    return () => { alive = false; };
  }, [open]);

  const kindOf: Record<RefType, 'course' | 'test' | 'checklist' | 'longread'> = { course: 'course', assessment: 'test', checklist: 'checklist', longread: 'longread' };
  const shown = (rows ?? []).filter((row) => row.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  async function pick(row: Pick) {
    setBusy(true);
    try { await onPick({ kind: kindOf[row.refType], title: row.title, refType: row.refType, refId: row.id }); } finally { setBusy(false); }
  }

  return (
    <Dialog labelledBy={id} onClose={onClose} open={open}>
      <h2 id={id}>{t('admin.mp.addExisting', 'Add existing')}</h2>
      <label className="rp-field">{t('admin.mp.search', 'Search by name')}<input onChange={(event) => setSearch(event.target.value)} value={search} /></label>
      {failed && <p role="alert">{t('admin.mp.pickerError', 'Unable to read the library.')}</p>}
      {rows === null && !failed && <p className="hm-muted">{t('admin.mp.loading', 'Loading...')}</p>}
      {rows !== null && shown.length === 0 && <p className="hm-muted">{t('admin.mp.pickerEmpty', 'Nothing found in the library.')}</p>}
      <ul className="mp-pick">
        {shown.slice(0, 60).map((row) => (
          <li key={`${row.refType}:${row.id}`}>
            <button disabled={busy} onClick={() => { void pick(row); }} type="button"><span>{row.title}</span><small>{t(`admin.mp.kind.${kindOf[row.refType]}`, kindOf[row.refType])}</small></button>
          </li>
        ))}
      </ul>
      <div className="ds-dialog__actions"><button className="ds-button ds-button--secondary ds-button--md" onClick={onClose} type="button">{t('admin.mp.close', 'Close')}</button></div>
    </Dialog>
  );
}

/** «Управление проектом»: name, members with roles, access for the organization, deleting. Only the owner changes things. */
export function ManageDialog({ open, project, onClose, onChanged, onDeleted }: {
  open: boolean; project: ProjectDetail; onClose: () => void; onChanged: () => void; onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const owner = project.role === 'owner';
  const [name, setName] = useState(project.name);
  const [candidates, setCandidates] = useState<MemberCandidate[]>([]);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<MemberRole>('viewer');
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setName(project.name); setProblem(null); } }, [open, project.name]);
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
    <Dialog className="mp-manage" labelledBy={id} onClose={onClose} open={open}>
      <h2 id={id}>{t('admin.mp.manage', 'Project management')}</h2>
      {owner && (
        <form className="rp-row" onSubmit={(event) => { event.preventDefault(); if (name.trim() && name.trim() !== project.name) void run(() => updateProject(project.id, { name: name.trim() })); }}>
          <label className="rp-field">{t('admin.mp.projectName', 'Project name')}<input maxLength={120} onChange={(event) => setName(event.target.value)} value={name} /></label>
          <Button disabled={busy || !name.trim() || name.trim() === project.name} size="sm" type="submit" variant="secondary">{t('admin.mp.rename', 'Rename')}</Button>
        </form>
      )}
      <h3>{t('admin.mp.members', 'Project members')} <span className="hm-muted">{project.members.length}</span></h3>
      {owner && (
        <form className="rp-row" onSubmit={(event) => { event.preventDefault(); if (userId) void run(async () => { await addProjectMember(project.id, userId, role); setUserId(''); }); }}>
          <label className="rp-field">{t('admin.mp.employee', 'Employee')}
            <select onChange={(event) => setUserId(event.target.value)} value={userId}>
              <option value="">{t('admin.mp.choose', 'Choose...')}</option>
              {free.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="rp-field">{t('admin.mp.roleLabel', 'Role')}
            <select onChange={(event) => setRole(event.target.value as MemberRole)} value={role}>
              {MEMBER_ROLES.map((value) => <option key={value} value={value}>{roleName(value)}</option>)}
            </select>
          </label>
          <Button disabled={busy || !userId} size="sm" type="submit">{t('admin.mp.add', 'Add')}</Button>
        </form>
      )}
      <ul className="mp-members">
        {project.members.map((member) => (
          <li key={member.userId}>
            <span><b>{member.name}</b><small>{member.email}</small></span>
            {member.role === 'owner' || !owner ? <span className="hm-muted">{roleName(member.role)}</span> : (
              <>
                <select aria-label={t('admin.mp.roleOf', 'Role of {{name}}', { name: member.name })} disabled={busy} onChange={(event) => { void run(() => setProjectMemberRole(project.id, member.userId, event.target.value as MemberRole)); }} value={member.role}>
                  {MEMBER_ROLES.map((value) => <option key={value} value={value}>{roleName(value)}</option>)}
                </select>
                <button aria-label={t('admin.mp.removeMember', 'Remove {{name}}', { name: member.name })} className="ds-button ds-button--text ds-button--icon" disabled={busy} onClick={() => { void run(() => removeProjectMember(project.id, member.userId)); }} type="button">×</button>
              </>
            )}
          </li>
        ))}
      </ul>
      <h3>{t('admin.mp.rights', 'Access rights')}</h3>
      <ul className="mp-rights">
        {(['owner', 'editor', 'assigner', 'viewer'] as const).map((value) => <li key={value}><b>{roleName(value)}</b> {t(`admin.mp.roleHint.${value}`, value)}</li>)}
      </ul>
      {owner && (
        <label className="rp-field">{t('admin.mp.orgAccess', 'For the whole organization')}
          <select disabled={busy} onChange={(event) => { void run(() => updateProject(project.id, { orgAccess: event.target.value === 'view' ? 'view' : 'none' })); }} value={project.orgAccess}>
            <option value="none">{t('admin.mp.orgNone', 'Members only')}</option>
            <option value="view">{t('admin.mp.orgView', 'Everyone can view')}</option>
          </select>
        </label>
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="ds-dialog__actions">
        {owner && <Button disabled={busy} onClick={() => setConfirm(true)} type="button" variant="danger">{t('admin.mp.deleteProject', 'Delete project')}</Button>}
        <Button onClick={onClose} type="button">{t('admin.mp.done', 'Done')}</Button>
      </div>
      <ConfirmDialog busy={busy} cancelLabel={t('common.cancel', 'Cancel')} confirmLabel={t('admin.mp.deleteProject', 'Delete project')} danger
        message={t('admin.mp.deleteMessage', 'The project and its records will disappear from the list.')} onCancel={() => setConfirm(false)}
        onConfirm={() => { void run(async () => { await deleteProject(project.id); setConfirm(false); onDeleted(); }); }} open={confirm}
        title={t('admin.mp.deleteTitle', 'Delete the project?')} />
    </Dialog>
  );
}
