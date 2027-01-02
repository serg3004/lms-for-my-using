import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import {
  addProjectMember, deleteProject, listCandidates, removeProjectMember, setProjectMemberRole, updateProject,
  type MemberCandidate, type MemberRole, type ProjectDetail,
} from '../../shared/api/materialProjects.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { Segmented, gradientOf } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { initialsOf } from './initials.js';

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

/** The name being edited; it goes back to the saved one each time the window opens. */
function useProjectName(open: boolean, saved: string, setProblem: (problem: string | null) => void) {
  const [name, setName] = useState(saved);
  const [renaming, setRenaming] = useState(false);
  useEffect(() => { if (open) { setName(saved); setRenaming(false); setProblem(null); } }, [open, saved, setProblem]);
  return { name, setName, renaming, setRenaming };
}

/** Who may still be added, and what is chosen in the row that adds them. */
function useMemberForm(open: boolean, owner: boolean) {
  const [candidates, setCandidates] = useState<MemberCandidate[]>([]);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<MemberRole>('viewer');
  useEffect(() => {
    if (!open || !owner) return;
    const controller = new AbortController();
    void listCandidates('', controller.signal).then(setCandidates).catch(() => undefined);
    return () => controller.abort();
  }, [open, owner]);
  return { candidates, userId, setUserId, role, setRole };
}

type Run = (action: () => Promise<unknown>) => Promise<void>;

function ProjectNameField({ project, owner, busy, naming: { name, setName, renaming, setRenaming }, onRun }: {
  project: ProjectDetail; owner: boolean; busy: boolean; naming: ReturnType<typeof useProjectName>; onRun: Run;
}) {
  const { t } = useTranslation();
  return (
    <div className="lr-field">
      <label htmlFor="mp-manage-name">{t('admin.mp.projectName', 'Project name')}</label>
      {renaming ? (
        <form className="lr-mrow" onSubmit={(event) => { event.preventDefault(); if (name.trim() && name.trim() !== project.name) void onRun(async () => { await updateProject(project.id, { name: name.trim() }); setRenaming(false); }); else setRenaming(false); }}>
          <input autoFocus className="lr-input" id="mp-manage-name" maxLength={120} onChange={(event) => setName(event.target.value)} value={name} />
          <Button disabled={busy || !name.trim()} size="sm" type="submit" variant="primary">{t('admin.mp.save', 'Save')}</Button>
        </form>
      ) : (
        <div className="lr-mrow"><b id="mp-manage-name">{project.name}</b>{owner && <Button onClick={() => setRenaming(true)} size="sm" type="button" variant="secondary"><LineIcon name="pen" size={15} /> {t('admin.mp.rename', 'Rename')}</Button>}</div>
      )}
    </div>
  );
}

function AddMember({ project, busy, members: { candidates, userId, setUserId, role, setRole }, fieldRef, onRun }: {
  project: ProjectDetail; busy: boolean; members: ReturnType<typeof useMemberForm>; fieldRef: RefObject<HTMLSelectElement | null>; onRun: Run;
}) {
  const { t } = useTranslation();
  const free = candidates.filter((person) => !project.members.some((member) => member.userId === person.id));
  const roleName = (value: string) => t(`admin.mp.role.${value}`, value);
  return (
    <form className="lr-madd" onSubmit={(event) => { event.preventDefault(); if (userId) void onRun(async () => { await addProjectMember(project.id, userId, role); setUserId(''); }); }}>
      <select aria-label={t('admin.mp.employee', 'Employee')} className="lr-input" ref={fieldRef} onChange={(event) => setUserId(event.target.value)} value={userId}>
        <option value="">{t('learn.lm.chooseEmployee')}</option>
        {free.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
      <select aria-label={t('admin.mp.roleLabel', 'Role')} className="lr-input" onChange={(event) => setRole(event.target.value as MemberRole)} value={role}>
        {MEMBER_ROLES.map((value) => <option key={value} value={value}>{roleName(value)}</option>)}
      </select>
      <Button disabled={busy} type="submit" variant="secondary"><LineIcon name="plus" size={16} /> {t('admin.mp.add', 'Add')}</Button>
    </form>
  );
}

/** «Управление проектом»: name, members with roles, access for the organization, deleting. Only the owner changes things. */
export function ManageDialog({ open, project, onClose, onChanged, onDeleted }: {
  open: boolean; project: ProjectDetail; onClose: () => void; onChanged: () => void; onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const owner = project.role === 'owner';
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const employeeRef = useRef<HTMLSelectElement>(null);

  const naming = useProjectName(open, project.name, setProblem);
  const members = useMemberForm(open, owner);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try { await action(); onChanged(); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); } finally { setBusy(false); }
  }

  const roleName = (value: string) => t(`admin.mp.role.${value}`, value);

  return (
    <WindowFrame
      footer={<>
        {owner && <Button disabled={busy} onClick={() => setConfirm(true)} type="button" variant="danger"><LineIcon name="trash" size={16} /> {t('admin.mp.deleteProject', 'Delete project')}</Button>}
        <Button onClick={onClose} type="button" variant="primary">{t('admin.mp.done', 'Done')}</Button>
      </>}
      {...(owner ? { initialFocusRef: employeeRef } : {})} onClose={onClose} open={open} title={t('admin.mp.manage', 'Project management')} wide
    >
      <ProjectNameField busy={busy} naming={naming} onRun={run} owner={owner} project={project} />
      <h4 className="lr-h4">{t('admin.mp.members', 'Project members')} <span className="lr-mbadge">{project.members.length}</span></h4>
      {owner && <AddMember busy={busy} fieldRef={employeeRef} members={members} onRun={run} project={project} />}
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
