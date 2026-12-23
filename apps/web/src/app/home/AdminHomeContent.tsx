import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { getAdminHome, type AdminHome } from '../../shared/api/adminHome.js';
import { sendAssignmentReminders } from '../../shared/api/assignmentActions.js';
import { periodBounds, type ReportConfig } from '../../shared/api/reportLibrary.js';
import { formatDate } from '../../shared/formatDate.js';
import { IconTile, LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { Button, Dialog, PageState, Tabs } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { periodProblem } from '../reports/model.js';
import { PeriodSelect } from '../reports/PeriodSelect.js';
import { AreaChart, HeatTable, Ring, Spark } from './HomeParts.js';
import { ACTIVITY_GROUP, ACTIVITY_TABS, percentOf, readOnboardingHidden, writeOnboardingHidden, type ActivityTab } from './model.js';
import { SystemCard } from './SystemCard.js';

const STEPS = [
  { key: 'structure', href: '/admin/departments' },
  { key: 'people', href: '/admin/users' },
  { key: 'course', href: '/admin/courses' },
  { key: 'assignment', href: '/admin/assignments' },
] as const;
type ChartTab = 'all' | 'completions' | 'assignments';
const CHART_TABS: readonly ChartTab[] = ['all', 'completions', 'assignments'];
const CHART_PERIODS = ['7', '30', '90', 'custom'] as const;

function Delta({ value, label }: { value: number; label: string }) {
  return <span className={`hm-delta${value > 0 ? ' hm-delta--up' : ''}`}>{value > 0 ? '+' : ''}{value} {label}</span>;
}

function GettingStarted({ onboarding, onTour }: { onboarding: AdminHome['onboarding']; onTour: () => void }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(readOnboardingHidden);
  const done = STEPS.filter((step) => onboarding[step.key]).length;
  if (hidden || done === STEPS.length) return null;
  return (
    <section aria-labelledby="hm-start" className="rp-panel">
      <div className="hm-head">
        <h2 id="hm-start">{t('admin.home.start.title', 'Getting started')} <span className="hm-muted">{done}/{STEPS.length}</span></h2>
        <span className="hm-actions">
          <Button onClick={onTour} size="sm" type="button" variant="secondary">{t('admin.home.start.tour', 'One-minute tour')}</Button>
          <Button onClick={() => { writeOnboardingHidden(true); setHidden(true); }} size="sm" type="button" variant="secondary">{t('admin.home.start.hide', 'Hide')}</Button>
        </span>
      </div>
      <ol className="hm-steps">
        {STEPS.map((step) => (
          <li className={onboarding[step.key] ? 'is-done' : undefined} key={step.key}>
            <span aria-hidden="true" className="hm-steps__mark">{onboarding[step.key] ? <LineIcon name="check" size={16} /> : null}</span>
            <span className="hm-steps__text">
              <Link to={step.href}>{t(`admin.home.start.step.${step.key}`, step.key)}</Link>
              <span className="hm-muted">{t(`admin.home.start.hint.${step.key}`, '')}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Attention({ data, onReload }: { data: AdminHome['attention']; onReload: () => void }) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const rows: { key: string; count: number; href: string; icon: LineIconName; tone: 'amber' | 'red' | 'blue' }[] = [
    { key: 'outOfZone', count: data.outOfZone, href: '/admin/geo-map', icon: 'map' as const, tone: 'red' as const },
    { key: 'invited', count: data.invitedUsers, href: '/admin/users', icon: 'mail' as const, tone: 'amber' as const },
    { key: 'overdue', count: data.overdue, href: '/admin/assignments', icon: 'clock' as const, tone: 'red' as const },
    { key: 'drafts', count: data.draftCourses, href: '/admin/courses', icon: 'file' as const, tone: 'blue' as const },
  ].filter((row) => row.count > 0);

  async function remind() {
    setBusy(true);
    try {
      const sent = await sendAssignmentReminders(data.overdueAssignmentIds);
      setResult(t('admin.home.attention.sent', 'Reminders sent: {{sent}}, not delivered: {{failed}}', { sent: sent.sent, failed: sent.failed }));
      onReload();
    } catch {
      setResult(t('admin.home.attention.sendError', 'Unable to send the reminders. Try again later.'));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <section aria-labelledby="hm-attention" className="rp-panel">
      <div className="hm-head">
        <h2 id="hm-attention">{t('admin.home.attention.title', 'Needs attention')} {rows.length > 0 && <span className="hm-count">{rows.length}</span>}</h2>
        {data.overdueAssignmentIds.length > 0 && <Button onClick={() => setConfirm(true)} size="sm" type="button" variant="secondary">{t('admin.home.attention.remindAll', 'Remind everyone waiting')}</Button>}
      </div>
      {rows.length === 0 ? <p className="hm-muted">{t('admin.home.attention.empty', 'Nothing needs attention right now.')}</p> : (
        <ul className="hm-attention">
          {rows.map((row) => (
            <li key={row.key}>
              <IconTile name={row.icon} size={44} tone={row.tone} />
              <b>{row.count}</b>
              <span>{t(`admin.home.attention.${row.key}`, row.key)}</span>
              <Link className="ds-button ds-button--secondary ds-button--sm" to={row.href}>{t('admin.home.attention.open', 'Open')}</Link>
            </li>
          ))}
        </ul>
      )}
      {result && <p className="hm-muted" role="status">{result}</p>}
      <Dialog className="hm-dialog" initialFocusRef={cancel} labelledBy="hm-remind-title" onClose={() => setConfirm(false)} open={confirm}>
        <h2 id="hm-remind-title">{t('admin.home.attention.confirmTitle', 'Send reminders?')}</h2>
        <p>{t('admin.home.attention.confirmText', 'Learners with overdue assignments will get a notification. Up to {{count}} assignments are taken.', { limit: data.overdueAssignmentIds.length })}</p>
        <div className="hm-actions">
          <Button disabled={busy} onClick={() => { void remind(); }} type="button">{t('admin.home.attention.send', 'Send')}</Button>
          <button className="ds-button ds-button--secondary ds-button--md" onClick={() => setConfirm(false)} ref={cancel} type="button">{t('common.cancel', 'Cancel')}</button>
        </div>
      </Dialog>
    </section>
  );
}

function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog className="hm-dialog" labelledBy="hm-tour-title" onClose={onClose} open={open}>
      <h2 id="hm-tour-title">{t('admin.home.tour.title', 'One-minute tour')}</h2>
      <ol className="hm-tour">
        {STEPS.map((step) => (
          <li key={step.key}>
            <b>{t(`admin.home.start.step.${step.key}`, step.key)}</b>
            <span>{t(`admin.home.tour.${step.key}`, '')}</span>
            <Link onClick={onClose} to={step.href}>{t('admin.home.attention.open', 'Open')}</Link>
          </li>
        ))}
      </ol>
      <div className="hm-actions"><Button onClick={onClose} type="button">{t('admin.home.tour.close', 'Got it')}</Button></div>
    </Dialog>
  );
}

export function AdminHomeContent() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [period, setPeriod] = useState<ReportConfig>({ period: '30' });
  const [chartTab, setChartTab] = useState<ChartTab>('all');
  const [activityTab, setActivityTab] = useState<ActivityTab>('all');
  const [tour, setTour] = useState(false);
  const problem = periodProblem(period);
  const bounds = periodBounds(period);

  const { state, reload } = useAsyncData<AdminHome | null>(
    (signal) => (problem ? Promise.resolve(null) : getAdminHome(bounds, signal)),
    [JSON.stringify(period)],
    {
      unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.home.loadError', 'Unable to load the home page. Try again later.'),
    },
  );
  const loaded = state.status === 'loaded' ? state.data : null;
  const last = useRef<AdminHome | null>(null);
  if (loaded) last.current = loaded;
  // While a new period is loading (or a custom period is not finished) the previous numbers stay on the screen.
  const data = loaded ?? last.current;

  if (state.status === 'loading' && !data) return <PageState message={t('admin.loading', 'Loading admin dashboard...')} variant="loading" />;
  if ((state.status === 'error' || state.status === 'unauthenticated') && !data) return <PageState message={state.message} title={t('admin.title', 'Admin dashboard')} variant="error" />;

  const names = { completions: t('admin.home.chart.completions', 'Completed'), assignments: t('admin.home.chart.assignments', 'Assigned') };
  const lines = data ? (chartTab === 'all' ? ['assignments', 'completions'] as const : [chartTab]).map((key) => ({ key, points: data.series[key] })) : [];
  const activity = data ? data.activity.filter((item) => activityTab === 'all' || ACTIVITY_GROUP[item.type] === activityTab) : [];

  return (
    <div className="hm-page">
      {data && <GettingStarted onboarding={data.onboarding} onTour={() => setTour(true)} />}
      <Tour onClose={() => setTour(false)} open={tour} />
      {data?.truncated && <p className="rp-note" role="status">{t('admin.reportsPage.truncated', 'There is too much data: only the first 5000 records are counted. Narrow the period or add a filter.')}</p>}

      {data && (
        <>
          <div className="hm-kpi">
            <article className="hm-card">
              <div className="hm-card__head"><IconTile name="users" tone="violet" /><h3>{t('admin.home.kpi.users', 'Users')}</h3></div>
              <b className="hm-card__value">{data.kpi.users.total}</b>
              <Delta label={t('admin.home.kpi.last30', 'for 30 days')} value={data.kpi.users.last30} />
              <Spark label={t('admin.home.kpi.users', 'Users')} line={data.kpi.users.spark} />
            </article>
            <article className="hm-card">
              <div className="hm-card__head"><IconTile name="book" tone="blue" /><h3>{t('admin.home.kpi.courses', 'Courses')}</h3></div>
              <b className="hm-card__value">{data.kpi.courses.published}<small>/{data.kpi.courses.total}</small></b>
              <span className="hm-muted">{t('admin.home.kpi.published', 'published')}</span>
              <Ring label={t('admin.home.kpi.courses', 'Courses')} value={percentOf(data.kpi.courses.published, data.kpi.courses.total)} />
            </article>
            <article className="hm-card">
              <div className="hm-card__head"><IconTile name="activity" tone="teal" /><h3>{t('admin.home.kpi.completion', 'Completion')}</h3></div>
              <b className="hm-card__value">{data.kpi.completion.percent}%</b>
              <Delta label={t('admin.home.kpi.perMonth', 'for the month')} value={data.kpi.completion.deltaMonth} />
              <Ring label={t('admin.home.kpi.completion', 'Completion')} value={data.kpi.completion.percent} />
            </article>
            <article className="hm-card">
              <div className="hm-card__head"><IconTile name="award" tone="amber" /><h3>{t('admin.home.kpi.certificates', 'Certificates')}</h3></div>
              <b className="hm-card__value">{data.kpi.certificates.total}</b>
              <Delta label={t('admin.home.kpi.last30', 'for 30 days')} value={data.kpi.certificates.last30} />
              <Spark label={t('admin.home.kpi.certificates', 'Certificates')} line={data.kpi.certificates.spark} />
            </article>
          </div>

          <div className="rp-grid">
            <section aria-labelledby="hm-chart" className="rp-panel">
              <div className="hm-head">
                <h2 id="hm-chart">{t('admin.home.chart.title', 'Learning progress')}</h2>
                <Tabs idPrefix="hm-chart" label={t('admin.home.chart.tabs', 'Chart data')} onChange={(key) => setChartTab(key as ChartTab)} tabs={CHART_TABS.map((key) => ({ key, label: t(`admin.home.chart.tab.${key}`, key) }))} value={chartTab} />
              </div>
              <PeriodSelect chips config={period} label={t('admin.home.chart.period', 'Period')} onChange={setPeriod} periods={CHART_PERIODS} />
              {problem && <p className="rp-note rp-note--error" role="alert">{problem === 'order' ? t('admin.reportsPage.periodOrder', 'The start day is after the end day.') : t('admin.reportsPage.periodIncomplete', 'Choose both days.')}</p>}
              <div aria-labelledby={`hm-chart-tab-${chartTab}`} id="hm-chart-panel" role="tabpanel">
                <AreaChart label={t('admin.home.chart.title', 'Learning progress')} lang={lang} lines={lines} names={names} />
              </div>
            </section>
            <Attention data={data.attention} onReload={() => { void reload(); }} />
          </div>

          <div className="rp-grid">
            <section aria-labelledby="hm-funnel" className="rp-panel">
              <h2 id="hm-funnel">{t('admin.home.funnel.title', 'Learning funnel')}</h2>
              <ul className="rp-bars">
                {([['assigned', data.funnel.assigned], ['started', data.funnel.started], ['passed', data.funnel.passed], ['certificates', data.funnel.certificates]] as const).map(([key, value]) => (
                  <li key={key}>
                    <span>{t(`admin.home.funnel.${key}`, key)}</span>
                    <span aria-hidden="true" className="rp-bars__track"><span className={`rp-bars__fill rp-bars__fill--${key}`} style={{ width: `${percentOf(value, data.funnel.assigned)}%` }} /></span>
                    <b>{value} · {percentOf(value, data.funnel.assigned)}%</b>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="hm-departments" className="rp-panel">
              <h2 id="hm-departments">{t('admin.home.departments.title', 'Departments')}</h2>
              {data.departments.length === 0 ? <p className="hm-muted">{t('admin.home.departments.empty', 'No departments with assignments yet.')}</p> : (
                <ul className="rp-bars">
                  {data.departments.map((item) => (
                    <li key={item.id}>
                      <span>{item.name}</span>
                      <span aria-hidden="true" className="rp-bars__track"><span className="rp-bars__fill" style={{ width: `${item.percent}%` }} /></span>
                      <b>{item.percent}%</b>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <SystemCard lang={lang} />
          </div>

          <div className="rp-grid">
            <section aria-labelledby="hm-deadlines" className="rp-panel">
              <div className="hm-head">
                <h2 id="hm-deadlines">{t('admin.home.deadlines.title', 'Upcoming deadlines')}</h2>
                <Link className="ds-button ds-button--secondary ds-button--sm" to="/admin/assignments">{t('admin.home.deadlines.all', 'All')}</Link>
              </div>
              {data.deadlines.length === 0 ? <p className="hm-muted">{t('admin.home.deadlines.empty', 'No deadlines in the next 14 days.')}</p> : (
                <ul className="hm-deadlines">
                  {data.deadlines.map((item) => (
                    <li key={`${item.userId}:${item.courseId}`}>
                      <time className="hm-chip" dateTime={item.dueAt}>{formatDate(item.dueAt, lang, { day: 'numeric', month: 'short' })}</time>
                      <span><b>{item.name}</b><br /><span className="hm-muted">{item.course}</span></span>
                      <span aria-hidden="true" className="rp-bars__track"><span className="rp-bars__fill" style={{ width: `${item.percent}%` }} /></span>
                      {item.overdue && <span className="hm-badge hm-badge--late">{t('admin.home.deadlines.overdue', 'Overdue')}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="hm-activity" className="rp-panel">
              <h2 id="hm-activity">{t('admin.home.activity.title', 'Recent activity')}</h2>
              <Tabs idPrefix="hm-activity" label={t('admin.home.activity.tabs', 'Kind of events')} onChange={(key) => setActivityTab(key as ActivityTab)} tabs={ACTIVITY_TABS.map((key) => ({ key, label: t(`admin.home.activity.tab.${key}`, key) }))} value={activityTab} />
              <div aria-labelledby={`hm-activity-tab-${activityTab}`} id="hm-activity-panel" role="tabpanel">
                {activity.length === 0 ? <p className="hm-muted">{t('admin.home.activity.empty', 'No recent activity.')}</p> : (
                  <ul className="hm-activity">
                    {activity.map((item) => (
                      <li key={`${item.type}:${item.id}`}>
                        <span>{t(`admin.home.activity.${item.type}`, item.type, { name: item.name, course: item.course ?? '' })}</span>
                        <time className="hm-muted" dateTime={item.date}>{formatDate(item.date, lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          <section aria-labelledby="hm-heat" className="rp-panel">
            <h2 id="hm-heat">{t('admin.home.heat.title', 'Learning map')}</h2>
            <p className="hm-muted">{t('admin.home.heat.hint', 'Average progress of employees: departments by courses.')}</p>
            <HeatTable empty={t('admin.home.heat.empty', 'The map appears when courses are assigned to employees.')} heat={data.heatmap} />
          </section>
        </>
      )}
    </div>
  );
}
