import { useTranslation } from 'react-i18next';

import type { LongreadList } from '../../shared/api/longreads.js';

export type LongreadStatus = '' | 'published' | 'draft';

const options = [
  { value: '', key: 'admin.longreadList.statusAll', fallback: 'All ({{count}})', count: 'all' },
  { value: 'published', key: 'admin.longreadList.statusPublished', fallback: 'Published ({{count}})', count: 'published' },
  { value: 'draft', key: 'admin.longreadList.statusDraft', fallback: 'Drafts ({{count}})', count: 'draft' },
] as const;

/**
 * The state filter of the longreads. The server counts one level, so with folders on the shown one (`level`; undefined when the whole
 * library is listed) a number would leave out what lies inside them.
 */
export function LongreadStatusFilter({ value, onChange, counts, level, folders }: {
  value: LongreadStatus;
  onChange: (value: LongreadStatus) => void;
  counts: LongreadList['counts'] | undefined;
  level: string | null | undefined;
  folders: readonly { parentId: string | null }[] | undefined;
}) {
  const { t } = useTranslation();
  const uncounted = level !== undefined && Boolean(folders?.some((folder) => folder.parentId === level));
  return (
    <label style={{ display: 'grid', gap: 4, minWidth: 0 }}>{t('admin.longreadList.filterStatus', 'Status')}
      <select value={value} onChange={(event) => onChange(event.target.value as LongreadStatus)}>
        {options.map((option) => <option key={option.value} value={option.value}>{uncounted ? t(`${option.key}Plain`) : t(option.key, { defaultValue: option.fallback, count: counts?.[option.count] ?? 0 })}</option>)}
      </select>
    </label>
  );
}
