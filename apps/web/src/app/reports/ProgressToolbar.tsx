import { useTranslation } from 'react-i18next';

import { PROGRESS_STATES, type ProgressResponse, type ReportConfig, type ReportFormat, type ReportPeriod } from '../../shared/api/reportLibrary.js';
import { FilterChips, type FilterDefinition } from '../../shared/filterChips.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Menu } from '../../shared/ui.js';
import { FILTER_KEYS, filterValue, setFilter, withPeriod, type FilterKey } from './model.js';

const START_PERIODS: readonly ReportPeriod[] = ['30', '90', 'week', 'pweek', 'month', 'pmonth', 'year', 'custom', 'all'];
const ROLES = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const;

function StartDate({ config, onChange }: { config: ReportConfig; onChange: (config: ReportConfig) => void }) {
  const { t } = useTranslation();
  return (
    <span className="filter-chips__chip">
      <span className="filter-chips__name">{t('admin.reportsPage.startDate')}:</span>
      <select aria-label={t('admin.reportsPage.startDate')} onChange={(event) => onChange(withPeriod(config, event.target.value as ReportPeriod))} value={config.period}>
        {START_PERIODS.map((period) => <option key={period} value={period}>{t(`admin.reportsPage.startPeriod.${period}`)}</option>)}
      </select>
      {config.period === 'custom' && (
        <>
          <input aria-label={t('admin.reportsPage.periodFrom')} max={config.to || undefined} onChange={(event) => onChange({ ...config, from: event.target.value || undefined })} type="date" value={config.from ?? ''} />
          <input aria-label={t('admin.reportsPage.periodTo')} min={config.from || undefined} onChange={(event) => onChange({ ...config, to: event.target.value || undefined })} type="date" value={config.to ?? ''} />
        </>
      )}
    </span>
  );
}

type Props = {
  config: ReportConfig;
  data: ProgressResponse | null;
  shown: FilterKey[];
  onShown: (keys: FilterKey[]) => void;
  onChange: (config: ReportConfig) => void;
  onReset: () => void;
  onExport?: (format: ReportFormat) => void;
  onSaveView?: () => void;
};

function useFilterDefinitions(data: ProgressResponse | null): FilterDefinition[] {
  const { t } = useTranslation();
  const named = (list: Array<{ id: string; name: string }> | undefined) => (list ?? []).map((item) => ({ value: item.id, label: item.name }));
  return [
    { key: 'departmentId', label: t('admin.reportsPage.filter.department'), options: named(data?.filterOptions.departments) },
    { key: 'groupId', label: t('admin.reportsPage.filter.group'), options: named(data?.filterOptions.groups) },
    { key: 'courseId', label: t('admin.reportsPage.filter.course'), options: (data?.courseOptions ?? []).map((item) => ({ value: item.id, label: item.title })) },
    { key: 'role', label: t('admin.reportsPage.filter.role'), options: ROLES.map((role) => ({ value: role, label: t(`admin.roles.options.${role}`, role) })) },
    { key: 'state', label: t('admin.reportsPage.filter.state'), options: PROGRESS_STATES.map((item) => ({ value: item, label: t(`admin.reportsPage.status.${item}`) })) },
  ];
}

/** The row of «Анализ прогресса»: filters, «Дата начала», export, saving the view and reset. */
export function ProgressToolbar({ config, data, shown, onShown, onChange, onReset, onExport, onSaveView }: Props) {
  const { t } = useTranslation();
  const filters = useFilterDefinitions(data);
  const active = [...new Set([...FILTER_KEYS.filter((key) => filterValue(config, key)), ...shown])];
  const values = Object.fromEntries(FILTER_KEYS.map((key) => [key, filterValue(config, key)]));
  return (
    <section className="an-card an-toolbar">
      <FilterChips
        active={active}
        addLabel={<><LineIcon name="filter" size={14} /> {t('common.filters.add', 'Add filter')}</>}
        extra={<StartDate config={config} onChange={onChange} />}
        filters={filters}
        onAdd={(key) => onShown([...shown, key as FilterKey])}
        onChange={(key, value) => onChange(setFilter(config, key as FilterKey, value))}
        onRemove={(key) => { onShown(shown.filter((item) => item !== key)); onChange(setFilter(config, key as FilterKey, '')); }}
        values={values}
      />
      <div className="an-actions">
        {onExport && (
          <Menu buttonClassName="ds-button ds-button--secondary ds-button--sm" label={<><LineIcon name="download" size={14} /> {t('admin.reportsPage.export')}</>}>
            <button onClick={() => onExport('csv')} role="menuitem" type="button">{t('admin.reportsPage.exportCsv')}</button>
            <button onClick={() => onExport('xlsx')} role="menuitem" type="button">{t('admin.reportsPage.exportXlsx')}</button>
          </Menu>
        )}
        {onSaveView && <button aria-label={t('admin.reportsPage.saveView')} className="an-icon" onClick={onSaveView} title={t('admin.reportsPage.saveView')} type="button"><LineIcon name="save" size={16} /></button>}
        <button aria-label={t('admin.reportsPage.reset')} className="an-icon" onClick={onReset} title={t('admin.reportsPage.reset')} type="button"><LineIcon name="refresh" size={16} /></button>
      </div>
    </section>
  );
}
