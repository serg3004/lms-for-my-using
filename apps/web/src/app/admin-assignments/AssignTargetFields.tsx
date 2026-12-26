import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { Avatar, Button, SearchInput } from '../../shared/ui.js';
import { isActiveUser, type AssignChoice, type AssignTarget } from './assignTargets.js';
import { getUserLabel } from './model.js';
import type { AssignmentsData } from './useAssignmentsData.js';

const PICK_LIMIT = 60;

type FieldsProps = { data: AssignmentsData; choice: AssignChoice; onChange: (choice: Partial<AssignChoice>) => void };

/** «Ученикам»: the search, the list with ticks, «Выбрать показанных» and «Снять выбор». */
function LearnerPicker({ data, choice, onChange }: FieldsProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = data.users.filter((user) => isActiveUser(user) && (!needle || `${getUserLabel(user)} ${user.firstName} ${user.lastName} ${user.email}`.toLowerCase().includes(needle))).slice(0, PICK_LIMIT);
  const toggle = (id: string) => {
    const next = new Set(choice.picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange({ picked: next });
  };
  return (
    <div className="lr-lbl">
      <span>{t('admin.assignmentsView.assignWindow.learners', 'Learners')} <em className="as-count">{choice.picked.size}</em></span>
      <SearchInput className="as-pick__search" onChange={setQuery} placeholder={t('admin.assignmentsView.assignWindow.search', 'Search by name or email')} value={query} />
      <div className="as-pick">
        {shown.length === 0 ? <p className="lr-msg">{t('admin.assignmentsView.assignWindow.nobody', 'Nobody found.')}</p> : shown.map((user) => (
          <label className={choice.picked.has(user.id) ? 'as-pick__row as-pick__row--on' : 'as-pick__row'} key={user.id}>
            <input checked={choice.picked.has(user.id)} onChange={() => toggle(user.id)} type="checkbox" />
            <span aria-hidden="true"><Avatar firstName={user.firstName} lastName={user.lastName || undefined} size="sm" /></span>
            <span><b>{getUserLabel(user)}</b><small>{[user.department?.name, user.memberships?.[0] ? t(`admin.roles.options.${user.memberships[0].role}`, user.memberships[0].role) : null].filter(Boolean).join(' · ')}</small></span>
          </label>
        ))}
      </div>
      <span className="as-pick__tools">
        <Button onClick={() => onChange({ picked: new Set([...choice.picked, ...shown.map((user) => user.id)]) })} size="sm" type="button" variant="text">{t('admin.assignmentsView.assignWindow.pickShown', 'Select shown')}</Button>
        <Button onClick={() => onChange({ picked: new Set() })} size="sm" type="button" variant="text">{t('admin.assignmentsView.assignWindow.clear', 'Clear selection')}</Button>
      </span>
    </div>
  );
}

/** «Кому назначить»: people, a group or a department (the last two only when the person may read them). */
export function AssignTargetFields({ data, choice, onChange }: FieldsProps) {
  const { t } = useTranslation();
  const options: { key: AssignTarget; icon: LineIconName; label: string; show: boolean }[] = [
    { key: 'users', icon: 'user', label: t('admin.assignmentsView.assignWindow.toUsers', 'Learners'), show: true },
    { key: 'group', icon: 'users', label: t('admin.assignmentsView.assignWindow.toGroup', 'A group'), show: data.groups.length > 0 },
    { key: 'department', icon: 'layers', label: t('admin.assignmentsView.assignWindow.toDepartment', 'A department'), show: data.departments.length > 0 },
  ];
  const parents = new Set(data.departments.map((department) => department.id));
  return (
    <>
      <div className="lr-lbl">
        <span>{t('admin.assignmentsView.assignWindow.target', 'Assign to')}</span>
        <div className="lib-switch as-target" role="group">
          {options.filter((option) => option.show).map((option) => (
            <button aria-pressed={choice.target === option.key} key={option.key} onClick={() => onChange({ target: option.key })} type="button"><LineIcon name={option.icon} size={16} /><span>{option.label}</span></button>
          ))}
        </div>
      </div>
      {choice.target === 'users' ? <LearnerPicker choice={choice} data={data} onChange={onChange} /> : null}
      {choice.target === 'group' ? (
        <label className="lr-lbl">{t('admin.assignmentsView.assignWindow.group', 'Group')}
          <select className="lr-input" onChange={(event) => onChange({ groupId: event.target.value })} value={choice.groupId}>
            {data.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>
      ) : null}
      {choice.target === 'department' ? (
        <>
          <label className="lr-lbl">{t('admin.assignmentsView.assignWindow.department', 'Department')}
            <select className="lr-input" onChange={(event) => onChange({ departmentId: event.target.value })} value={choice.departmentId}>
              {data.departments.map((department) => <option key={department.id} value={department.id}>{department.parentId && parents.has(department.parentId) ? '— ' : ''}{department.name}</option>)}
            </select>
          </label>
          <label className="as-check"><input checked={choice.nested} onChange={(event) => onChange({ nested: event.target.checked })} type="checkbox" />{t('admin.assignmentsView.assignWindow.nested', 'Including sub-departments')}</label>
        </>
      ) : null}
    </>
  );
}
