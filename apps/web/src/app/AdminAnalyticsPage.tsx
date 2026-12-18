import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { getOverview, type OverviewResponse, type ReportConfig } from '../shared/api/reportLibrary.js';
import { formatDate } from '../shared/formatDate.js';
import { EmptyState, PageState, StatCard, TableWrap } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { periodProblem, share } from './reports/model.js';
import { PeriodSelect } from './reports/PeriodSelect.js';

type Bar = { id: string; name: string; value: number };

/** A line of completions per day (or per week): inline SVG with a value table for readers who cannot see the picture. */
function Series({ series, label, lang }: { series: OverviewResponse['series']; label: string; lang: string }) {
  const width = 640;
  const height = 180;
  const max = Math.max(1, ...series.map((point) => point.value));
  const step = series.length > 1 ? width / (series.length - 1) : width;
  const points = series.map((point, index) => `${Math.round(index * step)},${Math.round(height - (point.value / max) * (height - 16) - 8)}`).join(' ');
  return (
    <figure className="rp-chart">
      <svg aria-label={label} className="rp-chart__svg" preserveAspectRatio="none" role="img" viewBox={`0 0 ${width} ${height}`}>
        <line className="rp-chart__axis" x1="0" x2={width} y1={height - 8} y2={height - 8} />
        <polyline className="rp-chart__line" fill="none" points={points} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption>
        <span>{series[0] ? formatDate(series[0].date, lang) : ''}</span>
        <span>{label}: {series.reduce((sum, point) => sum + point.value, 0)}</span>
        <span>{series.length > 0 ? formatDate(series[series.length - 1]!.date, lang) : ''}</span>
      </figcaption>
    </figure>
  );
}

function Bars({ items, empty, suffix = '' }: { items: Bar[]; empty: string; suffix?: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0) return <p className="rp-muted">{empty}</p>;
  return (
    <ul className="rp-bars">
      {items.map((item) => (
        <li key={item.id}>
          <span className="rp-bars__name">{item.name}</span>
          <span aria-hidden="true" className="rp-bars__track"><span className="rp-bars__fill" style={{ width: `${Math.round((item.value / max) * 100)}%` }} /></span>
          <b>{item.value}{suffix}</b>
        </li>
      ))}
    </ul>
  );
}

function Donut({ kpi, label }: { kpi: OverviewResponse['kpi']; label: string }) {
  const parts = [
    { key: 'passed', value: kpi.passed },
    { key: 'failed', value: kpi.failed },
    { key: 'inProgress', value: kpi.inProgress },
    { key: 'notStarted', value: kpi.notStarted },
  ];
  const total = Math.max(1, parts.reduce((sum, part) => sum + part.value, 0));
  const radius = 40;
  const length = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <svg aria-label={label} className="rp-donut" role="img" viewBox="0 0 100 100">
      {parts.map((part) => {
        const dash = (part.value / total) * length;
        const node = <circle className={`rp-donut__${part.key}`} cx="50" cy="50" fill="none" key={part.key} r={radius} strokeDasharray={`${dash} ${length - dash}`} strokeDashoffset={-offset} strokeWidth="14" transform="rotate(-90 50 50)" />;
        offset += dash;
        return node;
      })}
      <text className="rp-ring__text" dominantBaseline="central" textAnchor="middle" x="50" y="50">{kpi.percent}%</text>
    </svg>
  );
}

export function AnalyticsContent() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [config, setConfig] = useState<ReportConfig>({ period: '30' });
  const [userId, setUserId] = useState('');
  const [courseId, setCourseId] = useState('');
  const problem = periodProblem(config);
  const key = JSON.stringify([config, userId, courseId]);

  const { state } = useAsyncData<OverviewResponse | null>(
    (signal) => (problem ? Promise.resolve(null) : getOverview({ ...config, courseIds: courseId ? [courseId] : undefined }, userId, signal)),
    [key],
    {
      unauthenticated: t('admin.reportsPage.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.analyticsPage.loadError', 'Unable to build the analytics.'),
    },
  );
  const data = state.status === 'loaded' ? state.data : null;

  return (
    <div className="rp-page">
      <div className="rp-filters">
        <PeriodSelect config={config} onChange={setConfig} />
        <label className="rp-field">
          <span>{t('admin.analyticsPage.course', 'Course')}</span>
          <select onChange={(event) => setCourseId(event.target.value)} value={courseId}>
            <option value="">{t('admin.analyticsPage.allCourses', 'All courses')}</option>
            {(data?.options.courses ?? []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <label className="rp-field">
          <span>{t('admin.analyticsPage.employee', 'Employee')}</span>
          <select onChange={(event) => setUserId(event.target.value)} value={userId}>
            <option value="">{t('admin.analyticsPage.allEmployees', 'All employees')}</option>
            {(data?.options.users ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <Link className="ds-button ds-button--secondary ds-button--sm" to="/admin/reports">{t('admin.analyticsPage.toReports', 'Reports and files')}</Link>
      </div>

      {problem && <p className="rp-note rp-note--error" role="alert">{problem === 'order' ? t('admin.reportsPage.periodOrder', 'The start day is after the end day.') : t('admin.reportsPage.periodIncomplete', 'Choose both days.')}</p>}
      {state.status === 'loading' && !problem && <PageState message={t('admin.analyticsPage.loading', 'Building the analytics...')} variant="loading" />}
      {(state.status === 'error' || state.status === 'unauthenticated') && <PageState message={state.message} title={t('admin.analyticsPage.title', 'Analytics')} variant="error" />}

      {data && (
        <>
          {data.truncated && <p className="rp-note" role="status">{t('admin.reportsPage.truncated', 'There is too much data: only the first 5000 records are counted. Narrow the period or add a filter.')}</p>}
          {data.kpi.assigned === 0 ? (
            <EmptyState message={t('admin.reportsPage.emptyMessage', 'Change the period or the filters.')} title={t('admin.reportsPage.emptyTitle', 'No data for this view')} />
          ) : (
            <>
              <div className="rp-tiles">
                <StatCard label={t('admin.analyticsPage.kpi.trained', 'Trained')} value={`${data.kpi.percent}%`} />
                <StatCard label={t('admin.analyticsPage.kpi.assigned', 'Assigned')} value={data.kpi.assigned} />
                <StatCard label={t('admin.analyticsPage.kpi.passed', 'Passed')} trend={`${share(data.kpi.passed, data.kpi.assigned)}%`} value={data.kpi.passed} />
                <StatCard label={t('admin.analyticsPage.kpi.overdue', 'Overdue')} trend={`${share(data.kpi.overdue, data.kpi.assigned)}%`} value={data.kpi.overdue} />
                <StatCard label={t('admin.analyticsPage.kpi.avgScore', 'Average score')} value={data.kpi.avgScore === null ? '—' : data.kpi.avgScore} />
                <StatCard label={t('admin.analyticsPage.kpi.activeUsers', 'Employees')} value={data.kpi.activeUsers} />
                <StatCard label={t('admin.analyticsPage.kpi.courses', 'Courses')} value={data.kpi.courses} />
                <StatCard label={t('admin.analyticsPage.kpi.certificates', 'Certificates')} value={data.kpi.certificates} />
              </div>

              <div className="rp-grid">
                <section className="rp-panel">
                  <h2>{t('admin.analyticsPage.completions', 'Completed courses')}</h2>
                  <Series label={t('admin.analyticsPage.completionsTotal', 'Completed')} lang={lang} series={data.series} />
                </section>
                <section className="rp-panel">
                  <h2>{t('admin.analyticsPage.statuses', 'Results')}</h2>
                  <div className="rp-donut-box">
                    <Donut kpi={data.kpi} label={t('admin.analyticsPage.statuses', 'Results')} />
                    <ul className="rp-legend">
                      {(['passed', 'failed', 'inProgress', 'notStarted'] as const).map((item) => (
                        <li key={item}><span aria-hidden="true" className={`rp-dot rp-dot--${item}`} />{t(`admin.reportsPage.state.${item}`, item)}: <b>{data.kpi[item]}</b></li>
                      ))}
                    </ul>
                  </div>
                </section>
                <section className="rp-panel">
                  <h2>{t('admin.analyticsPage.byDepartment', 'Trained by department')}</h2>
                  <Bars empty={t('admin.analyticsPage.none', 'No data')} items={data.byDepartment.map((item) => ({ id: item.id, name: item.name, value: item.percent }))} suffix="%" />
                </section>
                <section className="rp-panel">
                  <h2>{t('admin.analyticsPage.overdueByCourse', 'Overdue by course')}</h2>
                  <Bars empty={t('admin.analyticsPage.noOverdue', 'Nothing is overdue')} items={data.overdueByCourse.filter((item) => item.overdue > 0).map((item) => ({ id: item.id, name: item.name, value: item.overdue }))} />
                </section>
                <section className="rp-panel">
                  <h2>{t('admin.analyticsPage.ranking', 'Best employees')}</h2>
                  <ol className="rp-rank">
                    {data.ranking.map((item) => <li key={item.id}><span>{item.name}</span><b>{item.passed}/{item.assigned} · {item.percent}%</b></li>)}
                  </ol>
                </section>
              </div>

              <section className="rp-panel">
                <h2>{t('admin.analyticsPage.courseTable', 'Courses')}</h2>
                <TableWrap>
                  <table className="rp-table">
                    <thead><tr>
                      <th scope="col">{t('admin.analyticsPage.course', 'Course')}</th>
                      <th scope="col">{t('admin.reportsPage.column.assigned', 'Assigned')}</th>
                      <th scope="col">{t('admin.reportsPage.state.passed', 'Passed')}</th>
                      <th scope="col">{t('admin.reportsPage.state.overdue', 'Overdue')}</th>
                      <th scope="col">{t('admin.analyticsPage.kpi.trained', 'Trained')}</th>
                    </tr></thead>
                    <tbody>
                      {data.courseTable.map((item) => (
                        <tr key={item.id}>
                          <td>{item.name}</td>
                          <td className="rp-num">{item.assigned}</td>
                          <td className="rp-num">{item.passed}</td>
                          <td className="rp-num">{item.overdue}</td>
                          <td className="rp-num">{item.percent}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function AdminAnalyticsPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.analyticsPage.title', 'Analytics'), href: '/admin/analytics', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        eyebrow={t('admin.analyticsPage.eyebrow', 'Analytics')}
        subtitle={t('admin.analyticsPage.subtitle', 'How the training goes: results, overdue work, departments and courses.')}
        title={t('admin.analyticsPage.title', 'Analytics')}
      />
      <AnalyticsContent />
    </AdminPageLayout>
  );
}
