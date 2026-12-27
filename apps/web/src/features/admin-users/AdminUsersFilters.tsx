import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { UserFieldView } from '../../shared/api/userFields.js';
import { FilterChips, type FilterDefinition } from '../../shared/filterChips.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, SearchInput } from '../../shared/ui.js';
import { fieldLabel, languageOf, optionLabel } from '../user-fields/model.js';
import { EMPTY_USER_FILTERS, USER_ROLES, type AdminUsersFilters as Filters } from './model.js';
import type { FilterOption } from './useUserFilterOptions.js';

const FIELD_PREFIX = 'field:';

/** One of the selects of the row: «Все роли», «Все подразделения», «Все группы». */
function FilterSelect({ label, all, value, options, onChange }: { label: string; all: string; value: string; options: Array<{ value: string; label: string }>; onChange: (value: string) => void }) {
  return (
    <select aria-label={label} className="lib-select" onChange={(event) => onChange(event.target.value)} value={value}>
      <option value="">{all}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

/** The one custom field the list can be filtered by (chips, as before): shown only when the organization has such fields, under the list, since the row of the reference has none. */
export function UserFieldFilter({ filters, onChange, fields }: { filters: Filters; onChange: (filters: Filters) => void; fields: UserFieldView[] }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const [added, setAdded] = useState<string | null>(null);
  const key = filters.fieldKey || added;
  const offered = fields.filter((field) => field.inFilters !== false || field.key === key);
  const definitions: FilterDefinition[] = offered.map((field): FilterDefinition => ({
    key: `${FIELD_PREFIX}${field.key}`,
    label: fieldLabel(field, language),
    ...(field.type === 'list' ? { options: (field.options ?? []).map((option) => ({ value: option.key, label: optionLabel(option, language) })) } : {}),
    ...(field.type === 'boolean' ? { options: [{ value: 'true', label: t('userFields.yes') }, { value: 'false', label: t('userFields.no') }] } : {}),
    ...(field.type === 'date' ? { type: 'date' as const } : {}),
  }));
  if (!offered.length) return null;
  return (
    <FilterChips
      active={key ? [`${FIELD_PREFIX}${key}`] : []}
      filters={definitions}
      onAdd={(next) => { setAdded(next.slice(FIELD_PREFIX.length)); onChange({ ...filters, fieldKey: next.slice(FIELD_PREFIX.length), fieldValue: '' }); }}
      onChange={(next, value) => onChange({ ...filters, fieldKey: next.slice(FIELD_PREFIX.length), fieldValue: value })}
      onClear={() => { setAdded(null); onChange({ ...filters, fieldKey: '', fieldValue: '' }); }}
      onRemove={() => { setAdded(null); onChange({ ...filters, fieldKey: '', fieldValue: '' }); }}
      values={filters.fieldKey ? { [`${FIELD_PREFIX}${filters.fieldKey}`]: filters.fieldValue ?? '' } : {}}
    />
  );
}

/** Stage 28.4 (reference «Пользователи»): the search «Имя, почта или должность» and the selects role / department / group; the status is chosen with the number cards above. */
export function AdminUsersFilters({ filters, onChange, departments = [], groups = [] }: { filters: Filters; onChange: (filters: Filters) => void; departments?: FilterOption[] | null; groups?: FilterOption[] | null }) {
  const { t } = useTranslation();
  const touched = Boolean(filters.query || filters.role || filters.status || filters.departmentId || filters.groupId || filters.fieldKey);
  return (
    <>
      <div className="lib-toolbar">
        <SearchInput label={t('admin.users.searchLabel', 'Search users')} onChange={(query) => onChange({ ...filters, query })} placeholder={t('people.users.searchPlaceholder')} value={filters.query} />
        <FilterSelect all={t('people.users.allRoles')} label={t('admin.users.roleLabel', 'Role')} onChange={(role) => onChange({ ...filters, role: role as Filters['role'] })} options={USER_ROLES.map((role) => ({ value: role, label: t(`admin.roles.options.${role}`, role) }))} value={filters.role} />
        {departments ? <FilterSelect all={t('people.users.allDepartments')} label={t('admin.users.fieldDepartment', 'Department')} onChange={(departmentId) => onChange({ ...filters, departmentId })} options={departments.map((item) => ({ value: item.id, label: `${item.child ? '— ' : ''}${item.name}` }))} value={filters.departmentId ?? ''} /> : null}
        {groups ? <FilterSelect all={t('people.users.allGroups')} label={t('people.users.groupLabel')} onChange={(groupId) => onChange({ ...filters, groupId })} options={groups.map((item) => ({ value: item.id, label: item.name }))} value={filters.groupId ?? ''} /> : null}
        {touched ? <Button onClick={() => onChange({ ...EMPTY_USER_FILTERS })} size="sm" type="button" variant="ghost"><LineIcon name="x" size={16} /> {t('people.users.resetFilters')}</Button> : null}
      </div>
    </>
  );
}
