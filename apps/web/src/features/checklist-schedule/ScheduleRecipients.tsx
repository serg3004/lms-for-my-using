import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listScheduleGroups, type ScheduleTarget } from '../../shared/api/checklistSchedule.js';
import type { UserSummary } from '../../shared/api/types.js';
import { listUsers } from '../../shared/api/users.js';
import { Button, Select } from '../../shared/ui.js';

const same = (a: ScheduleTarget, b: ScheduleTarget) => a.type === b.type && (a.type === 'manager_team' || (b.type !== 'manager_team' && a.id === b.id));
const fullName = (person: UserSummary) => `${person.firstName} ${person.lastName}`.trim();

/** People found by the search and the groups of the organization (the groups only for those who may see them). */
function useChoices(search: string, withGroups: boolean) {
  const [people, setPeople] = useState<UserSummary[]>([]);
  const [groups, setGroups] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    let live = true;
    Promise.resolve(listUsers({ status: 'active', pageSize: 50, search: search.trim() || undefined }))
      .then((page) => { if (live) setPeople(page?.items ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [search]);
  useEffect(() => {
    if (!withGroups) return undefined;
    let live = true;
    Promise.resolve(listScheduleGroups())
      .then((all) => { if (live && Array.isArray(all)) setGroups(all.filter((group) => group.status !== 'archived')); }).catch(() => undefined);
    return () => { live = false; };
  }, [withGroups]);
  return { people, groups };
}

type Props = { targets: ScheduleTarget[]; isManager: boolean; withGroups: boolean; disabled: boolean; onChange: (targets: ScheduleTarget[]) => void };

export function ScheduleRecipients({ targets, isManager, withGroups, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const { people, groups } = useChoices(search, withGroups);
  const add = (target: ScheduleTarget) => { if (!targets.some((entry) => same(entry, target))) onChange([...targets, target]); };
  const label = (target: ScheduleTarget) => (target.type === 'manager_team' ? t('checklists.schedule.myTeam') : target.name ?? t('checklists.schedule.unknown'));
  return <div style={{ display: 'grid', gap: 10 }}>
    <strong>{t('checklists.schedule.who')}</strong>
    {targets.length > 0 && <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 6, listStyle: 'none', margin: 0, padding: 0 }}>
      {targets.map((target) => <li key={target.type === 'manager_team' ? 'team' : target.id}>
        <Button type="button" variant="secondary" disabled={disabled} style={{ minHeight: 44 }} aria-label={t('checklists.schedule.remove', { name: label(target) })}
          onClick={() => onChange(targets.filter((entry) => !same(entry, target)))}>{label(target)} ×</Button>
      </li>)}
    </ul>}
    <label style={{ display: 'grid', gap: 4 }}>{t('checklists.schedule.search')}
      <input className="ds-input" type="search" value={search} disabled={disabled} style={{ minHeight: 44 }} onChange={(event) => setSearch(event.target.value)} />
    </label>
    <Select label={t('checklists.schedule.addPerson')} value="" disabled={disabled}
      onChange={(event) => { const person = people.find((entry) => entry.id === event.target.value); if (person) add({ type: 'user', id: person.id, name: fullName(person) }); }}>
      <option value="">{t('checklists.schedule.choose')}</option>
      {people.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}
    </Select>
    {groups.length > 0 && <Select label={t('checklists.schedule.addGroup')} value="" disabled={disabled}
      onChange={(event) => { const group = groups.find((entry) => entry.id === event.target.value); if (group) add({ type: 'group', id: group.id, name: group.name }); }}>
      <option value="">{t('checklists.schedule.choose')}</option>
      {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
    </Select>}
    {isManager && <Button type="button" variant="ghost" disabled={disabled} style={{ minHeight: 44, justifySelf: 'start' }} onClick={() => add({ type: 'manager_team' })}>{t('checklists.schedule.addTeam')}</Button>}
  </div>;
}
