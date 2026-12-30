import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { moveDepartment, updateDepartment } from '../../shared/api/departments.js';
import { dissolveDepartment, setDepartmentHead, type OrgDepartment } from '../../shared/api/organizationWorkspace.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Avatar, Button } from '../../shared/ui.js';
import { DepartmentMore } from './DepartmentMore.js';
import { ManagerRoleWarning } from './ManagerRoleWarning.js';
import { departmentOptions, departmentPath, departmentStats, personName, subtreeIds } from './model.js';
import { useOrg } from './orgContext.js';

const OWN_SHOWN = 6;

function DepartmentForm({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { index, act } = useOrg();
  const [name, setName] = useState(department.name);
  const [parentId, setParentId] = useState(department.parentId ?? '');
  const [headId, setHeadId] = useState(department.headId ?? '');
  const banned = subtreeIds(index, department.id);
  const inside = [...index.people].filter((person) => person.status !== 'suspended' && (person.departmentId ? banned.has(person.departmentId) : false));
  const head = department.headId ? index.personById.get(department.headId) : undefined;
  const heads = head && !inside.includes(head) ? [head, ...inside] : inside;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    await act(async () => {
      if (name.trim() !== department.name) await updateDepartment(department.id, { name: name.trim() });
      if (parentId !== (department.parentId ?? '')) await moveDepartment(department.id, parentId || null);
      if (headId !== (department.headId ?? '')) await setDepartmentHead(department.id, headId || null);
    }, t('org.card.saved'));
  }

  return (
    <form className="og-body" onSubmit={(event) => { void save(event); }} style={{ padding: 0 }}>
      <div className="og-grid og-grid--pair">
        <label className="og-field">{t('org.card.name')}<input maxLength={160} onChange={(event) => setName(event.target.value)} required value={name} /></label>
        <label className="og-field">{t('org.card.parent')}
          <select onChange={(event) => setParentId(event.target.value)} value={parentId}>
            <option value="">{t('org.card.topLevel')}</option>
            {departmentOptions(index, banned).map((option) => <option key={option.id} value={option.id}>{option.path}</option>)}
          </select>
        </label>
        <label className="og-field og-full">{t('org.card.head')}
          <select onChange={(event) => setHeadId(event.target.value)} value={headId}>
            <option value="">{t('org.card.noHead')}</option>
            {heads.map((person) => <option key={person.id} value={person.id}>{person.position ? `${personName(person)} · ${person.position}` : personName(person)}</option>)}
          </select>
        </label>
        <ManagerRoleWarning className="og-full" userId={headId} />
      </div>
      <div className="og-actions">
        <Button className="lr-btn" type="submit"><LineIcon name="save" size={16} />{t('org.card.save')}</Button>
        <Button className="lr-btn" onClick={() => navigate(`/admin/users?department=${department.id}`)} type="button" variant="secondary"><LineIcon name="users" size={16} />{t('org.card.allPeople')}</Button>
      </div>
    </form>
  );
}

function OwnPeople({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const { index, openTransfer } = useOrg();
  const own = index.people.filter((person) => person.departmentId === department.id);
  return (
    <>
      <h3 className="og-sec">{t('org.card.people')}</h3>
      <div className="og-actions"><Button className="lr-btn" onClick={() => openTransfer([], department.id)} type="button" variant="secondary"><LineIcon name="plus" size={16} />{t('org.card.addPeople')}</Button></div>
      {own.length === 0 ? <p className="og-empty">{t('org.card.nobody')}</p> : (
        <ul className="og-people">
          {own.slice(0, OWN_SHOWN).map((person) => (
            <li key={person.id}>
              <Avatar decorative firstName={person.firstName} lastName={person.lastName} size="sm" />
              <div><b>{personName(person)}</b><small>{[person.position ?? t('org.card.noPosition'), t(`org.role.${person.role}`)].join(' · ')}</small></div>
              {department.headId === person.id ? <span className="hd-badge hd-badge--info">{t('org.card.head')}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {own.length > OWN_SHOWN ? <p className="og-empty">{t('org.card.more', { count: own.length - OWN_SHOWN })}</p> : null}
    </>
  );
}

/** The chosen department: its numbers, name, place, head and people. */
export function DepartmentCard({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const { index, act, select, openNewDepartment } = useOrg();
  const [removing, setRemoving] = useState(false);
  const stats = departmentStats(index, department.id);
  const own = index.people.filter((person) => person.departmentId === department.id).length;

  async function remove() {
    setRemoving(false);
    const parent = department.parentId ?? index.departments.find((item) => item.id !== department.id)?.id;
    if (await act(() => dissolveDepartment(department.id), t('org.card.removed')) && parent) select(parent);
  }

  return (
    <article className="hd-card">
      <header className="og-head">
        <div><h2>{department.name}</h2><small>{departmentPath(index, department.id)}</small></div>
        <Button onClick={() => openNewDepartment(department.id)} size="sm" type="button" variant="secondary"><LineIcon name="plus" size={16} />{t('org.card.addNested')}</Button>
        <Button aria-label={t('org.card.remove')} disabled={index.departments.length <= 1} onClick={() => setRemoving(true)} size="sm" type="button" variant="danger"><LineIcon name="trash" size={16} /></Button>
      </header>
      <div className="og-body">
        <div className="og-stats">
          <div><b>{stats.people}</b><span>{t('org.card.statPeople')}</span></div>
          <div><b>{stats.nested}</b><span>{t('org.card.statNested')}</span></div>
          <div><b>{stats.percent}%</b><span>{t('org.card.statDone')}</span></div>
          <div><b>{stats.overdue}</b><span>{t('org.card.statOverdue')}</span></div>
        </div>
        <DepartmentForm department={department} key={`${department.id}|${department.name}|${department.parentId}|${department.headId}`} />
        <OwnPeople department={department} />
        <DepartmentMore department={department} />
      </div>
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('org.card.remove')}
        danger
        message={t('org.card.removeText', { name: department.name, nested: stats.nested, people: own })}
        onCancel={() => setRemoving(false)}
        onConfirm={() => { void remove(); }}
        open={removing}
        title={t('org.card.removeTitle')}
      />
    </article>
  );
}
