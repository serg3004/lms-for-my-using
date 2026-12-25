import { useTranslation } from 'react-i18next';

import { KpiFilters } from '../../shared/libraryChrome.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { fieldLabel, languageOf } from '../user-fields/model.js';
import type { AdminUsersFilters } from './model.js';
import type { useUserCounts } from './useUserCounts.js';

/** The number cards «Всего / Активные / Ожидают входа / Отключены»; pressing one filters the list by that status. */
export function UserStatusTiles({ counts, filters, onChange }: { counts: ReturnType<typeof useUserCounts>; filters: AdminUsersFilters; onChange: (filters: AdminUsersFilters) => void }) {
  const { t } = useTranslation();
  if (!counts) return null;
  return <KpiFilters
    items={[
      { key: 'all', value: counts.all, label: t('people.users.kpiAll') },
      { key: 'active', value: counts.active, label: t('people.users.kpiActive') },
      { key: 'invited', value: counts.invited, label: t('people.users.kpiInvited') },
      { key: 'suspended', value: counts.suspended, label: t('people.users.kpiOff') },
    ]}
    label={t('admin.users.kpi.kpiLabel')}
    onChange={(key) => onChange({ ...filters, status: key === 'all' ? '' : key as AdminUsersFilters['status'] })}
    value={filters.status || 'all'}
  />;
}

/** «Колонки»: which custom fields of the organization are shown as columns of the table. */
export function FieldColumnPicker({ fields, shown, onToggle }: { fields: UserFieldView[]; shown: string[]; onToggle: (key: string) => void }) {
  const { t, i18n } = useTranslation();
  if (fields.length === 0) return null;
  const language = languageOf(i18n.language);
  return <details className="td-actions"><summary>{t('userFields.columns')}</summary><div style={{ display: 'grid', gap: '0.25rem', padding: '0.5rem 0' }}>{fields.map((field) => <label key={field.key}><input type="checkbox" checked={shown.includes(field.key)} onChange={() => onToggle(field.key)} /> {fieldLabel(field, language)}</label>)}</div></details>;
}
