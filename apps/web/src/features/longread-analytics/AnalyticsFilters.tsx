import { useTranslation } from 'react-i18next';

import type { LongreadOverview, OverviewPeriod, OverviewQuery } from '../../shared/api/longreadOverview.js';

type Props = { baseId: string; filters: OverviewQuery; data: LongreadOverview | null; set: (change: Partial<OverviewQuery>) => void };

/** Period, longread and employee. */
export function AnalyticsFilters({ baseId, filters, data, set }: Props) {
  const { t } = useTranslation();
  const periods: { key: OverviewPeriod; label: string }[] = [
    { key: 'week', label: t('longreadLibraryAnalytics.period.week', 'Week') }, { key: 'month', label: t('longreadLibraryAnalytics.period.month', 'Month') },
    { key: 'quarter', label: t('longreadLibraryAnalytics.period.quarter', 'Quarter') }, { key: 'custom', label: t('longreadLibraryAnalytics.period.custom', 'Custom period') },
  ];

  return (
    <section aria-label={t('longreadLibraryAnalytics.filters', 'Filters')} className="lra-filters">
      <label htmlFor={`${baseId}-period`}>{t('longreadLibraryAnalytics.filter.period', 'Period')}
        <select id={`${baseId}-period`} onChange={(event) => set({ period: event.target.value as OverviewPeriod })} value={filters.period}>
          {periods.map((period) => <option key={period.key} value={period.key}>{period.label}</option>)}
        </select>
      </label>
      {filters.period === 'custom' && <>
        <label htmlFor={`${baseId}-from`}>{t('longreadLibraryAnalytics.filter.from', 'From')}<input id={`${baseId}-from`} onChange={(event) => set({ from: event.target.value || undefined })} type="date" value={filters.from ?? ''} /></label>
        <label htmlFor={`${baseId}-to`}>{t('longreadLibraryAnalytics.filter.to', 'To')}<input id={`${baseId}-to`} onChange={(event) => set({ to: event.target.value || undefined })} type="date" value={filters.to ?? ''} /></label>
      </>}
      <label htmlFor={`${baseId}-longread`}>{t('longreadLibraryAnalytics.filter.longread', 'Longread')}
        <select id={`${baseId}-longread`} onChange={(event) => set({ longreadId: event.target.value || undefined })} value={filters.longreadId ?? ''}>
          <option value="">{t('longreadLibraryAnalytics.filter.allLongreads', 'All ({{count}})', { count: data?.longreads.length ?? 0 })}</option>
          {data?.longreads.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <label htmlFor={`${baseId}-employee`}>{t('longreadLibraryAnalytics.filter.employee', 'Employee')}
        <select id={`${baseId}-employee`} onChange={(event) => set({ userId: event.target.value || undefined })} value={filters.userId ?? ''}>
          <option value="">{t('longreadLibraryAnalytics.filter.allEmployees', 'All employees')}</option>
          {data?.employees.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </section>
  );
}
