import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { UserFieldView } from '../../shared/api/userFields.js';
import { FilterChips, type FilterDefinition } from '../../shared/filterChips.js';
import { SavedViewsBar, useSavedViews } from '../../shared/savedViews.js';
import { fieldLabel, languageOf, optionLabel } from '../user-fields/model.js';
import { EMPTY_USER_FILTERS, USER_ROLES, USER_STATUSES, type AdminUsersFilters as Filters } from './model.js';

const FIELD_PREFIX = 'field:';

/** Stage 27.7: the people list filters as chips (role, status, one custom field at a time) plus saved views of the list. */
export function AdminUsersFilters({ filters, onChange, fields = [] }: { filters: Filters; onChange: (filters: Filters) => void; fields?: UserFieldView[] }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n.language);
  const saved = useSavedViews<Filters>('admin.users');
  const [added, setAdded] = useState<string[]>([]);
  const activeKeys = [
    ...(filters.role || added.includes('role') ? ['role'] : []),
    ...(filters.status || added.includes('status') ? ['status'] : []),
    ...(filters.fieldKey || added.some((key) => key.startsWith(FIELD_PREFIX)) ? [`${FIELD_PREFIX}${filters.fieldKey || added.find((key) => key.startsWith(FIELD_PREFIX))!.slice(FIELD_PREFIX.length)}`] : []),
  ];
  const definitions: FilterDefinition[] = [
    { key: 'role', label: t('admin.users.roleLabel', 'Role'), options: USER_ROLES.map((role) => ({ value: role, label: t(`admin.roles.options.${role}`, role) })) },
    { key: 'status', label: t('admin.users.statusLabel', 'Status'), options: USER_STATUSES.map((status) => ({ value: status, label: t(`admin.users.status.${status}`, status) })) },
    ...fields.map((field): FilterDefinition => ({
      key: `${FIELD_PREFIX}${field.key}`,
      label: fieldLabel(field, language),
      ...(field.type === 'list' ? { options: (field.options ?? []).map((option) => ({ value: option.key, label: optionLabel(option, language) })) } : {}),
      ...(field.type === 'boolean' ? { options: [{ value: 'true', label: t('userFields.yes') }, { value: 'false', label: t('userFields.no') }] } : {}),
      ...(field.type === 'date' ? { type: 'date' as const } : {}),
    })),
  ];
  const values: Record<string, string> = {
    role: filters.role, status: filters.status,
    ...(filters.fieldKey ? { [`${FIELD_PREFIX}${filters.fieldKey}`]: filters.fieldValue ?? '' } : {}),
  };
  function add(key: string) {
    // One custom field at a time: choosing another replaces the earlier one.
    if (key.startsWith(FIELD_PREFIX)) { setAdded((current) => [...current.filter((item) => !item.startsWith(FIELD_PREFIX)), key]); onChange({ ...filters, fieldKey: key.slice(FIELD_PREFIX.length), fieldValue: '' }); return; }
    setAdded((current) => [...current, key]);
  }
  function remove(key: string) {
    setAdded((current) => current.filter((item) => item !== key));
    if (key === 'role') onChange({ ...filters, role: '' });
    else if (key === 'status') onChange({ ...filters, status: '' });
    else onChange({ ...filters, fieldKey: '', fieldValue: '' });
  }
  function change(key: string, value: string) {
    if (key === 'role') onChange({ ...filters, role: value as Filters['role'] });
    else if (key === 'status') onChange({ ...filters, status: value as Filters['status'] });
    else onChange({ ...filters, fieldKey: key.slice(FIELD_PREFIX.length), fieldValue: value });
  }
  return (
    <div className="admin-users-filters">
      <label className="admin-users-filter"><span>{t('admin.users.searchLabel', 'Search users')}</span><input type="search" value={filters.query} onChange={(e) => onChange({ ...filters, query: e.target.value })} /></label>
      <FilterChips
        active={activeKeys}
        filters={definitions}
        onAdd={add}
        onChange={change}
        onClear={() => { setAdded([]); onChange({ ...EMPTY_USER_FILTERS, query: filters.query }); }}
        onRemove={remove}
        values={values}
      />
      <SavedViewsBar
        onApply={(state) => { setAdded([]); onChange(state); }}
        onRemove={saved.remove}
        onSave={(name) => saved.save(name, filters)}
        views={saved.views}
      />
    </div>
  );
}
