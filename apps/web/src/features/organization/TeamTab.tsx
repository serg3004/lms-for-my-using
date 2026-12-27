import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { addTeamMember, removeTeamMember, setDepartmentHead, setSeeBelow, TEAM_ROLES, type OrgDepartment, type TeamRole } from '../../shared/api/organizationWorkspace.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { SettingsToggle } from '../../shared/settingsParts.js';
import { Avatar, Button } from '../../shared/ui.js';
import { ManagerRoleWarning } from './ManagerRoleWarning.js';
import { personName } from './model.js';
import { useOrg } from './orgContext.js';
import { StructureTree } from './StructureTree.js';

function TeamList({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const { index, act } = useOrg();
  if (department.teamMembers.length === 0) return <p className="og-empty">{t('org.team.none')}</p>;
  return (
    <ul className="og-people">
      {department.teamMembers.map((member) => {
        const person = index.personById.get(member.userId);
        if (!person) return null;
        return (
          <li key={member.id}>
            <Avatar decorative firstName={person.firstName} lastName={person.lastName} size="sm" />
            <div><b>{personName(person)}</b><small>{t(`org.team.role.${member.role}`)}</small></div>
            <button aria-label={t('org.team.remove', { name: personName(person) })} className="ds-button ds-button--secondary ds-button--sm" onClick={() => { void act(() => removeTeamMember(member.id)); }} type="button"><LineIcon name="x" size={15} /></button>
          </li>
        );
      })}
    </ul>
  );
}

function TeamCard({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const { index, act } = useOrg();
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<TeamRole>('deputy');
  const active = index.people.filter((person) => person.status === 'active');
  const free = active.filter((person) => person.id !== department.headId && !department.teamMembers.some((member) => member.userId === person.id));
  const head = department.headId ? index.personById.get(department.headId) : undefined;
  const heads = head && !active.includes(head) ? [head, ...active] : active;

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!userId) return;
    if (await act(() => addTeamMember(department.id, userId, role), t('org.team.added'))) setUserId('');
  }

  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{department.name}</h2></div></header>
      <div className="og-body">
        <label className="og-field">{t('org.card.head')}
          <select onChange={(event) => { const next = event.target.value || null; void act(() => setDepartmentHead(department.id, next), t('org.card.saved')); }} value={department.headId ?? ''}>
            <option value="">{t('org.card.noHead')}</option>
            {heads.map((person) => <option key={person.id} value={person.id}>{personName(person)}</option>)}
          </select>
        </label>
        <ManagerRoleWarning userId={department.headId ?? ''} />
        <SettingsToggle
          checked={department.seeBelow}
          hint={t('org.team.seeBelowHint')}
          id={`org-see-below-${department.id}`}
          label={t('org.team.seeBelow')}
          onChange={(value) => { void act(() => setSeeBelow(department.id, value), t('org.card.saved')); }}
        />
        <h3 className="og-sec">{t('org.team.title')}</h3>
        <TeamList department={department} />
        {department.teamMembers.filter((member) => member.role === 'deputy').map((member) => <ManagerRoleWarning key={member.id} userId={member.userId} />)}
        <form className="og-body" onSubmit={(event) => { void add(event); }} style={{ padding: 0 }}>
          <div className="og-grid">
            <label className="og-field">{t('org.team.who')}
              <select onChange={(event) => setUserId(event.target.value)} value={userId}>
                <option value="">{t('org.more.choose')}</option>
                {free.map((person) => <option key={person.id} value={person.id}>{personName(person)}</option>)}
              </select>
            </label>
            <label className="og-field">{t('org.team.roleLabel')}
              <select onChange={(event) => setRole(event.target.value as TeamRole)} value={role}>
                {TEAM_ROLES.map((item) => <option key={item} value={item}>{t(`org.team.role.${item}`)}</option>)}
              </select>
            </label>
          </div>
          <div><Button disabled={!userId} type="submit"><LineIcon name="userPlus" size={16} />{t('org.team.add')}</Button></div>
        </form>
      </div>
    </section>
  );
}

/** «Команда»: the head, the deputies and other roles of a department, and what they see. */
export function TeamTab() {
  const { t } = useTranslation();
  const { index, selectedId } = useOrg();
  const department = (selectedId ? index.byId.get(selectedId) : undefined) ?? index.departments[0];
  if (!department) return <p className="og-empty">{t('org.empty')}</p>;
  return (
    <div className="og-split">
      <section className="hd-card">
        <header className="og-head"><div><h2>{t('org.structure')}</h2></div></header>
        <StructureTree />
      </section>
      <TeamCard department={department} key={department.id} />
    </div>
  );
}
