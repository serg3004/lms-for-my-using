import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { UserSummary } from '../../shared/api/types.js';
import { listUsers } from '../../shared/api/users.js';
import { Select } from '../../shared/ui.js';
import { ChecklistCheckboxOption } from '../admin-checklists/ChecklistHelpTip.js';
import type { TaskForm } from './taskForm.js';

export type { TaskForm };

/** Who fixes: the checked person, or one chosen employee. The list is an extra: without it the first choice stays. */
function TaskAssignee({ value, disabled, onChange }: { value: string | null; disabled: boolean; onChange: (userId: string | null) => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [people, setPeople] = useState<UserSummary[]>([]);
  useEffect(() => {
    let live = true;
    Promise.resolve(listUsers({ status: 'active', pageSize: 50, search: search.trim() || undefined }))
      .then((page) => { if (live) setPeople(page?.items ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [search]);
  return <div style={{ display: 'grid', gap: 8 }}>
    <label style={{ display: 'grid', gap: 4 }}>{t('checklists.tasks.settings.search')}
      <input type="search" value={search} disabled={disabled} onChange={(event) => setSearch(event.target.value)} style={{ minHeight: 44 }} />
    </label>
    <Select label={t('checklists.tasks.settings.assignee')} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">{t('checklists.tasks.settings.checked')}</option>
      {value && !people.some((person) => person.id === value) && <option value={value}>{t('checklists.tasks.settings.chosen')}</option>}
      {people.map((person) => <option key={person.id} value={person.id}>{`${person.firstName} ${person.lastName}`.trim()}</option>)}
    </Select>
  </div>;
}

/** Plan 28.11 (6): a criterion that did not pass becomes a task. */
export function TaskSettings({ value, disabled, onChange }: { value: TaskForm; disabled: boolean; onChange: (value: TaskForm) => void }) {
  const { t } = useTranslation();
  return <>
    <ChecklistCheckboxOption label={t('checklists.tasks.settings.on')} hint={t('checklists.tasks.settings.onHint')} checked={value.taskOnFail} disabled={disabled} onChange={(taskOnFail) => onChange({ ...value, taskOnFail })} />
    {value.taskOnFail && <div style={{ display: 'grid', gap: 10, margin: '0 0 12px 28px' }}>
      <label style={{ display: 'grid', gap: 4 }}>{t('checklists.tasks.settings.days')}
        <input type="number" min={1} max={365} value={value.taskDueDays} disabled={disabled} style={{ minHeight: 44, maxWidth: '8rem' }}
          onChange={(event) => onChange({ ...value, taskDueDays: Math.min(365, Math.max(1, Math.round(Number(event.target.value)) || 1)) })} />
      </label>
      <TaskAssignee value={value.taskAssigneeId} disabled={disabled} onChange={(taskAssigneeId) => onChange({ ...value, taskAssigneeId })} />
    </div>}
  </>;
}
