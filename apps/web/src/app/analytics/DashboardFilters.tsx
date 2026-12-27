import { useTranslation } from 'react-i18next';

import { DASHBOARD_DAYS, type DashboardPeriod, type OverviewResponse } from '../../shared/api/analytics.js';

export type DashboardFilter = { period: DashboardPeriod; courseId: string; userId: string };

type Props = { value: DashboardFilter; options: OverviewResponse['options'] | null; onChange: (value: DashboardFilter) => void };

/** «Период», «Курс», «Сотрудник» above the dashboard. */
export function DashboardFilters({ value, options, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <section className="an-card an-filters">
      <label className="an-field">
        <span>{t('analytics.filters.period')}</span>
        <select className="lr-input" onChange={(event) => onChange({ ...value, period: event.target.value as DashboardPeriod })} value={value.period}>
          {(Object.keys(DASHBOARD_DAYS) as DashboardPeriod[]).map((period) => <option key={period} value={period}>{t(`analytics.period.${period}`)}</option>)}
        </select>
      </label>
      <label className="an-field">
        <span>{t('analytics.filters.course')}</span>
        <select className="lr-input" onChange={(event) => onChange({ ...value, courseId: event.target.value })} value={value.courseId}>
          <option value="">{t('analytics.filters.all', { count: options?.courses.length ?? 0 })}</option>
          {options?.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
        </select>
      </label>
      <label className="an-field">
        <span>{t('analytics.filters.user')}</span>
        <select className="lr-input" onChange={(event) => onChange({ ...value, userId: event.target.value })} value={value.userId}>
          <option value="">{t('analytics.filters.allUsers')}</option>
          {options?.users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
        </select>
      </label>
    </section>
  );
}
