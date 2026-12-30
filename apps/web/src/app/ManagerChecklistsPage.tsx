import { AnalyticsFieldFilter } from '../features/user-fields/AnalyticsFieldFilter.js';
import { plainText } from '@lms/shared/rich-text';
import { useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { ChecklistSessionWizard } from '../features/admin-checklist-sessions/ChecklistSessionWizard.js';
import { MessageParticipantDialog } from '../features/admin-checklist-sessions/MessageParticipantDialog.js';
import { canMessageParticipant } from '../features/admin-checklist-sessions/domain.js';

import { listChecklists } from '../shared/api/checklists.js';
import { listChecklistSessions } from '../shared/api/checklistSessions.js';
import { downloadCsvFile, downloadXlsxFile } from '../shared/downloadCsv.js';
import { formatDate } from '../shared/formatDate.js';
import { describeChecklistSessionResult } from '../shared/checklistStatus.js';
import {
  exportManagerChecklistEmployees,
  exportManagerChecklistManagers,
  getManagerChecklistAnalytics,
  type ManagerChecklistAnalytics,
  type ManagerChecklistAnalyticsDepartmentRow,
  type ManagerChecklistAnalyticsManagerRow,
  type ManagerChecklistAnalyticsEmployeeRow,
} from '../shared/api/manager.js';
import type { ChecklistSessionParticipant, ChecklistSessionSummary, ChecklistSummary } from '../shared/api/types.js';
import { ManagerPageLayout } from '../shared/managerLayout.js';
import { ManagerViewSwitch } from './ManagerViewSwitch.js';
import { Button, Card, DataTable, PageState, StatCard, StatsGrid, type Column, type DataTableSort } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_DAYS = { week: 7, month: 30, quarter: 90 } as const;
type Period = keyof typeof PERIOD_DAYS | 'custom';

const COLORS = { low: '#dc2626', mid: '#d97706', high: '#0f9f6e', line: 'var(--color-primary)', text: 'var(--color-text)', muted: 'var(--color-text-muted)', border: 'var(--color-border)' };
const TREND_ARROW: Record<NonNullable<ManagerChecklistAnalyticsEmployeeRow['trend']>, string> = { up: '▲', down: '▼', flat: '▬' };

/** Exported for unit tests: resolves the period selector + optional custom bounds into an ISO `{from,to}` pair. */
export function resolvePeriodRange(period: Period, now: Date, customFrom: string, customTo: string): { from: string; to: string } {
  if (period === 'custom' && customFrom && customTo) return { from: new Date(customFrom).toISOString(), to: new Date(customTo).toISOString() };
  const days = period === 'custom' ? PERIOD_DAYS.month : PERIOD_DAYS[period];
  return { from: new Date(now.getTime() - days * DAY_MS).toISOString(), to: now.toISOString() };
}

const SORT_KEYS = ['employee', 'department', 'sessions', 'average'] as const;
type EmployeeSortKey = (typeof SORT_KEYS)[number];

/**
 * Exported for unit tests: client-side search / «no completed sessions» filter / sort of the (already
 * server-scoped) employee rows. Rows without a value always sort last, in either direction.
 */
export function filterAndSortEmployees(
  rows: ManagerChecklistAnalyticsEmployeeRow[],
  options: { query: string; onlyNoCompletion: boolean; performance: 'low' | 'high' | null; sort: DataTableSort | null },
): ManagerChecklistAnalyticsEmployeeRow[] {
  const needle = options.query.trim().toLocaleLowerCase();
  const filtered = rows.filter((row) => {
    if (options.onlyNoCompletion && row.completedCount > 0) return false;
    if (options.performance && row.performance !== options.performance) return false;
    if (!needle) return true;
    return [employeeName(row), row.email, row.department ?? ''].some((value) => value.toLocaleLowerCase().includes(needle));
  });
  if (!options.sort) return filtered;
  const { key, direction } = options.sort;
  const factor = direction === 'ascending' ? 1 : -1;
  const valueOf = (row: ManagerChecklistAnalyticsEmployeeRow): string | number | null => {
    if (key === 'employee') return employeeName(row).toLocaleLowerCase();
    if (key === 'department') return row.department?.toLocaleLowerCase() ?? null;
    if (key === 'sessions') return row.sessionsCount;
    if (key === 'average') return row.averagePercentage;
    return null;
  };
  return [...filtered].sort((a, b) => {
    const left = valueOf(a);
    const right = valueOf(b);
    if (left === null && right === null) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return left < right ? -factor : left > right ? factor : 0;
  });
}

function employeeName(row: { firstName: string; lastName: string }) {
  return [row.firstName, row.lastName].filter(Boolean).join(' ');
}

export function DistributionDonut({ distribution, t }: { distribution: ManagerChecklistAnalytics['distribution']; t: (key: string, fallback: string) => string }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const total = distribution.reduce((sum, bucket) => sum + bucket.count, 0);
  const labels: Record<string, string> = {
    low: t('manager.checklists.bucketLow', 'Low'),
    mid: t('manager.checklists.bucketMid', 'Mid'),
    high: t('manager.checklists.bucketHigh', 'High'),
  };
  const colorOf: Record<string, string> = { low: COLORS.low, mid: COLORS.mid, high: COLORS.high };

  let cumulative = 0;
  const radius = 60;
  const circumference = 2 * Math.PI * radius;
  const arcs = distribution.map((bucket) => {
    const fraction = total > 0 ? bucket.count / total : 0;
    const dash = fraction * circumference;
    const arc = { ...bucket, dash, offset: cumulative };
    cumulative += dash;
    return arc;
  });

  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16, color: COLORS.text }}>{t('manager.checklists.distributionTitle', 'Result distribution')}</h2>
        <button type="button" className="ds-button ds-button--ghost" onClick={() => setView(view === 'chart' ? 'table' : 'chart')}>
          {view === 'chart' ? t('manager.checklists.viewAsTable', 'View as table') : t('manager.checklists.viewAsChart', 'View as chart')}
        </button>
      </div>
      {view === 'chart' ? (
        <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
          <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={t('manager.checklists.distributionTitle', 'Result distribution')}>
            <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--color-border, #e3e8ef)" strokeWidth="16" />
            {arcs.map((arc) => (
              <circle
                key={arc.bucket}
                cx="70" cy="70" r={radius} fill="none"
                stroke={colorOf[arc.bucket]}
                strokeWidth="16"
                strokeDasharray={`${arc.dash} ${circumference - arc.dash}`}
                strokeDashoffset={-arc.offset}
                strokeLinecap="butt"
                transform="rotate(-90 70 70)"
              />
            ))}
            <text x="70" y="75" textAnchor="middle" fontSize="20" fontWeight="700" fill={COLORS.text}>{total}</text>
          </svg>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {distribution.map((bucket) => (
              <li key={bucket.bucket} style={{ display: 'flex', alignItems: 'center', gap: 8, color: COLORS.text }}>
                <span aria-hidden style={{ width: 12, height: 12, borderRadius: 4, background: colorOf[bucket.bucket], display: 'inline-block' }} />
                <span>{labels[bucket.bucket]}: <strong>{bucket.count}</strong></span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <caption className="ui-visually-hidden">{t('manager.checklists.distributionTitle', 'Result distribution')}</caption>
          <thead><tr><th scope="col">{t('manager.checklists.bucket', 'Bucket')}</th><th scope="col">{t('manager.checklists.count', 'Count')}</th></tr></thead>
          <tbody>
            {distribution.map((bucket) => <tr key={bucket.bucket}><td>{labels[bucket.bucket]}</td><td>{bucket.count}</td></tr>)}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function TrendLine({ trend, t }: { trend: ManagerChecklistAnalytics['trend']; t: (key: string, fallback: string) => string }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const width = 480;
  const height = 160;
  const padding = 24;

  const points = trend.map((point, index) => {
    const x = trend.length > 1 ? padding + (index / (trend.length - 1)) * (width - padding * 2) : width / 2;
    const y = height - padding - (point.averagePercentage / 100) * (height - padding * 2);
    return { ...point, x, y };
  });
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');

  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16, color: COLORS.text }}>{t('manager.checklists.trendTitle', 'Average score trend')}</h2>
        <button type="button" className="ds-button ds-button--ghost" onClick={() => setView(view === 'chart' ? 'table' : 'chart')}>
          {view === 'chart' ? t('manager.checklists.viewAsTable', 'View as table') : t('manager.checklists.viewAsChart', 'View as chart')}
        </button>
      </div>
      {trend.length === 0 ? (
        <PageState message={t('manager.checklists.trendEmpty', 'No completed sessions in this period yet.')} />
      ) : view === 'chart' ? (
        <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t('manager.checklists.trendTitle', 'Average score trend')}>
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="var(--color-border, #e3e8ef)" strokeWidth="1" />
          <path d={path} fill="none" stroke={COLORS.line} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          {points.map((point) => <circle key={point.date} cx={point.x} cy={point.y} r="4" fill={COLORS.line} />)}
        </svg>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <caption className="ui-visually-hidden">{t('manager.checklists.trendTitle', 'Average score trend')}</caption>
          <thead><tr><th scope="col">{t('manager.checklists.date', 'Date')}</th><th scope="col">{t('manager.checklists.average', 'Average')}</th><th scope="col">{t('manager.checklists.count', 'Count')}</th></tr></thead>
          <tbody>
            {trend.map((point) => <tr key={point.date}><td>{point.date}</td><td>{point.averagePercentage}%</td><td>{point.count}</td></tr>)}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function EmployeeSessionsDrilldown({ userId, from, to, t, onMessage }: { userId: string; from: string; to: string; t: (key: string, fallback: string) => string; onMessage?: (session: ChecklistSessionSummary) => void }) {
  const { state } = useAsyncData<ChecklistSessionSummary[]>(
    async () => (await listChecklistSessions({ learnerId: userId, scheduledFrom: from, scheduledTo: to, pageSize: 50 })).items,
    [userId, from, to],
    { unauthenticated: t('manager.checklists.loadError', 'Unable to load analytics.'), error: t('manager.checklists.loadError', 'Unable to load analytics.') },
  );

  if (state.status === 'loading') return <PageState message={t('manager.checklists.loading', 'Loading...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} variant="error" />;
  if (state.data.length === 0) return <PageState message={t('manager.checklists.employeeSessionsEmpty', 'No sessions for this employee in the selected period.')} />;

  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
      {state.data.map((session) => (
        <li key={session.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: `1px solid ${COLORS.border}` }}>
          <span>{plainText(session.checklist.title)}</span>
          {/* PR 303: rendered in the session's own timezone -- see AdminChecklistSessionsPage's list column for why. */}
          <span style={{ color: COLORS.muted }}>{session.scheduledAt ? formatDate(session.scheduledAt, undefined, { dateStyle: 'medium', timeZone: session.timezone }) : '—'}</span>
          <span>
            {(() => {
              if (!session.result.visible) return '—';
              const result = describeChecklistSessionResult(session.result);
              if (result.kind === 'scored') return `${result.percentage}%`;
              if (result.kind === 'finished') return t('checklists.finishedNoPoints', 'Completed');
              if (result.kind === 'notScored') return t('manager.checklists.notScored', 'Not scored (all skipped)');
              return '—';
            })()}
          </span>
          {onMessage && canMessageParticipant(session) && (
            <Button
              aria-label={`${t('manager.checklists.write', 'Write')}: ${plainText(session.checklist.title)}`}
              onClick={() => onMessage(session)}
              size="sm" type="button" variant="secondary"
            >
              {t('manager.checklists.write', 'Write')}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ManagerChecklistsPage({ Layout = ManagerPageLayout }: { Layout?: ComponentType<{ children: ReactNode; currentPath?: string }> } = {}) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const period = (searchParams.get('period') as Period | null) ?? 'month';
  const checklistId = searchParams.get('checklistId') ?? '';
  const customFrom = searchParams.get('from') ?? '';
  const customTo = searchParams.get('to') ?? '';
  const departmentId = searchParams.get('departmentId') ?? '';
  const managerId = searchParams.get('managerId') ?? '';
  const fieldFilters = searchParams.get('fieldFilters') || undefined;
  const searchQuery = searchParams.get('q') ?? '';
  const onlyNoCompletion = searchParams.get('noCompletion') === '1';
  const performanceParam = searchParams.get('performance');
  const performance: 'low' | 'high' | null = performanceParam === 'low' || performanceParam === 'high' ? performanceParam : null;
  const sortKey = searchParams.get('sort') as EmployeeSortKey | null;
  const sort: DataTableSort | null = sortKey && SORT_KEYS.includes(sortKey) ? { key: sortKey, direction: searchParams.get('dir') === 'desc' ? 'descending' : 'ascending' } : null;
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [wizardLearner, setWizardLearner] = useState<ChecklistSessionParticipant | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [messageTarget, setMessageTarget] = useState<ChecklistSessionSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The filter must not vanish while a department change reloads the analytics.
  const departmentOptions = useRef<{ id: string; name: string }[]>([]);
  const managerOptions = useRef<{ id: string; name: string }[]>([]);

  const { from, to } = useMemo(() => resolvePeriodRange(period, new Date(), customFrom, customTo), [period, customFrom, customTo]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    setSearchParams(next, { replace: true });
  }

  const { state } = useAsyncData<ManagerChecklistAnalytics>(
    () => getManagerChecklistAnalytics({ from, to, checklistId: checklistId || undefined, departmentId: departmentId || undefined, fieldFilters, managerId: managerId || undefined }),
    [from, to, checklistId, departmentId, managerId, fieldFilters],
    { unauthenticated: t('manager.checklists.loadError', 'Unable to load analytics.'), error: t('manager.checklists.loadError', 'Unable to load analytics.') },
  );
  const { state: checklistsState } = useAsyncData<ChecklistSummary[]>(listChecklists, [], { unauthenticated: '', error: '' });
  const checklists = checklistsState.status === 'loaded' ? checklistsState.data : [];
  if (state.status === 'loaded') {
    departmentOptions.current = state.data.departmentOptions;
    managerOptions.current = state.data.managerOptions ?? [];
  }

  const exporting = useRef(false);
  async function exportReport(format: 'csv' | 'xlsx', table: 'employees' | 'managers' = 'employees') {
    if (exporting.current) return;
    exporting.current = true;
    try {
      const file = table === 'managers' ? await exportManagerChecklistManagers({
        from, to, checklistId: checklistId || undefined, departmentId: departmentId || undefined,
        fieldFilters, managerId: managerId || undefined, format,
      }) : await exportManagerChecklistEmployees({
        from, to,
        checklistId: checklistId || undefined,
        departmentId: departmentId || undefined,
        fieldFilters, managerId: managerId || undefined,
        q: searchQuery.trim() || undefined,
        noCompletion: onlyNoCompletion ? 'true' : undefined,
        performance: performance ?? undefined,
        sort: sort ? (sort.key as EmployeeSortKey) : undefined,
        dir: sort ? (sort.direction === 'descending' ? 'desc' : 'asc') : undefined,
        format,
      });
      if (format === 'xlsx') await downloadXlsxFile(file.filename, file.rows, table === 'managers' ? t('manager.checklists.managersTitle', 'By manager') : t('manager.checklists.employeesTableLabel', 'Employees'));
      else downloadCsvFile(file.filename, file.csv);
    } catch {
      setNotice(t('manager.checklists.exportError', 'Unable to export the table.'));
    } finally {
      exporting.current = false;
    }
  }

  function openWizard(learner: ChecklistSessionParticipant | null) {
    setWizardLearner(learner);
    setWizardOpen(true);
  }
  const toParticipant = (row: ManagerChecklistAnalyticsEmployeeRow): ChecklistSessionParticipant => ({ id: row.userId, firstName: row.firstName, lastName: row.lastName, email: row.email, position: null });
  const rows = state.status === 'loaded' ? filterAndSortEmployees(state.data.employees, { query: searchQuery, onlyNoCompletion, performance, sort }) : [];

  const columns: Column<ManagerChecklistAnalyticsEmployeeRow>[] = [
    { key: 'employee', label: t('manager.checklists.employee', 'Employee'), priority: 'primary', sortable: true, render: employeeName },
    { key: 'department', label: t('manager.checklists.department', 'Department'), priority: 'secondary', sortable: true, render: (row) => row.department ?? '—' },
    { key: 'sessions', label: t('manager.checklists.sessions', 'Sessions'), priority: 'secondary', sortable: true, render: (row) => row.sessionsCount },
    { key: 'average', label: t('manager.checklists.average', 'Average'), priority: 'primary', sortable: true, render: (row) => (row.averagePercentage === null ? '—' : `${row.averagePercentage}%`) },
    { key: 'trend', label: t('manager.checklists.trend', 'Trend'), priority: 'secondary', render: (row) => (row.trend ? <span aria-label={t(`manager.checklists.trend.${row.trend}`, row.trend)}>{TREND_ARROW[row.trend]}</span> : '—') },
    {
      key: 'actions',
      label: t('manager.checklists.actions', 'Actions'),
      priority: 'secondary',
      render: (row) => (
        <Button aria-label={`${t('manager.checklists.schedule', 'Schedule')}: ${employeeName(row)}`} onClick={() => openWizard(toParticipant(row))} size="sm" type="button" variant="secondary">
          {t('manager.checklists.schedule', 'Schedule')}
        </Button>
      ),
    },
  ];
  const managerName = (row: ManagerChecklistAnalyticsManagerRow) => row.managerId === null ? t('manager.checklists.noManager', 'No manager') : row.name || '—';
  const managerColumns: Column<ManagerChecklistAnalyticsManagerRow>[] = [
    { key: 'manager', label: t('manager.checklists.managerFilter', 'Manager'), priority: 'primary', render: managerName },
    { key: 'employees', label: t('manager.checklists.employees', 'Employees'), priority: 'secondary', render: (row) => row.employeesCount },
    { key: 'completed', label: t('manager.checklists.completedSessions', 'Completed sessions'), priority: 'secondary', render: (row) => row.completedCount },
    { key: 'average', label: t('manager.checklists.average', 'Average'), priority: 'primary', render: (row) => row.averagePercentage === null ? '—' : `${row.averagePercentage}%` },
  ];
  const departmentColumns: Column<ManagerChecklistAnalyticsDepartmentRow>[] = [
    { key: 'department', label: t('manager.checklists.department', 'Department'), priority: 'primary', render: (row) => row.name },
    { key: 'employees', label: t('manager.checklists.employees', 'Employees'), priority: 'secondary', render: (row) => row.employeesCount },
    { key: 'sessions', label: t('manager.checklists.sessions', 'Sessions'), priority: 'secondary', render: (row) => row.sessionsCount },
    { key: 'average', label: t('manager.checklists.average', 'Average'), priority: 'primary', render: (row) => (row.averagePercentage === null ? '—' : `${row.averagePercentage}%`) },
    { key: 'noCompletion', label: t('manager.checklists.noCompletionShort', 'No completed sessions'), priority: 'secondary', render: (row) => row.noCompletionCount },
  ];

  return (
    <Layout currentPath="/manager/checklists">
      {Layout === ManagerPageLayout && <ManagerViewSwitch current="employees" />}
      <header style={{ marginBottom: 20 }}>
        <div style={{ color: 'var(--color-primary)', fontSize: 12, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 8 }}>{t('manager.checklists.eyebrow', 'Workplace training')}</div>
        <h1 style={{ margin: 0, fontSize: 'clamp(28px,4vw,36px)' }}>{t('manager.checklists.title', 'Checklist analytics')}</h1>
        <p style={{ margin: '8px 0 0', color: 'var(--color-text-muted)' }}>{t('manager.checklists.subtitle', 'How your team is performing on workplace-training checklists.')}</p>
      </header>

      <Card style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,200px),1fr))', gap: 16, marginBottom: 20 }}>
        <AnalyticsFieldFilter value={fieldFilters} onChange={(value) => updateParam('fieldFilters', value)} />
        <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
          {t('manager.checklists.periodFilter', 'Period')}
          <select className="ds-input" value={period} onChange={(event) => updateParam('period', event.target.value)}>
            <option value="week">{t('manager.checklists.periodWeek', 'Week')}</option>
            <option value="month">{t('manager.checklists.periodMonth', 'Month')}</option>
            <option value="quarter">{t('manager.checklists.periodQuarter', 'Quarter')}</option>
            <option value="custom">{t('manager.checklists.periodCustom', 'Custom')}</option>
          </select>
        </label>
        {period === 'custom' && (
          <>
            <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
              {t('manager.checklists.from', 'From')}
              <input className="ds-input" type="date" value={customFrom} onChange={(event) => updateParam('from', event.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
              {t('manager.checklists.to', 'To')}
              <input className="ds-input" type="date" value={customTo} onChange={(event) => updateParam('to', event.target.value)} />
            </label>
          </>
        )}
        <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
          {t('manager.checklists.checklistFilter', 'Checklist')}
          <select className="ds-input" value={checklistId} onChange={(event) => updateParam('checklistId', event.target.value)}>
            <option value="">{t('manager.checklists.allChecklists', 'All checklists')}</option>
            {checklists.map((checklist) => <option key={checklist.id} value={checklist.id}>{plainText(checklist.title)}</option>)}
          </select>
        </label>
        {departmentOptions.current.length > 0 && (
          <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
            {t('manager.checklists.departmentFilter', 'Department')}
            <select className="ds-input" value={departmentId} onChange={(event) => updateParam('departmentId', event.target.value)}>
              <option value="">{t('manager.checklists.allDepartments', 'All departments')}</option>
              {departmentOptions.current.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
        )}
        <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
          {t('manager.checklists.managerFilter', 'Manager')}
          <select aria-label={t('manager.checklists.managerFilter', 'Manager')} className="ds-input" value={managerId} onChange={(event) => updateParam('managerId', event.target.value)}>
            <option value="">{t('manager.checklists.allManagers', 'All managers')}</option>
            <option value="unassigned">{t('manager.checklists.noManager', 'No manager')}</option>
            {managerId && managerId !== 'unassigned' && !managerOptions.current.some((option) => option.id === managerId) && <option value={managerId} disabled>{t('manager.checklists.managerUnavailable', 'Manager unavailable')}</option>}
            {managerOptions.current.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
          {t('manager.checklists.searchLabel', 'Search employees')}
          <input className="ds-input" type="search" value={searchQuery} onChange={(event) => updateParam('q', event.target.value)} placeholder={t('manager.checklists.searchPlaceholder', 'Name, email or department')} />
        </label>
        <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
          {t('manager.checklists.performanceFilter', 'Result')}
          <select className="ds-input" value={performance ?? ''} onChange={(event) => updateParam('performance', event.target.value)}>
            <option value="">{t('manager.checklists.performanceAll', 'All results')}</option>
            <option value="low">{t('manager.checklists.performanceLow', 'Low completion')}</option>
            <option value="high">{t('manager.checklists.performanceHigh', 'High completion')}</option>
          </select>
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600, minHeight: 44 }}>
          <input type="checkbox" style={{ width: 20, height: 20, flex: 'none' }} checked={onlyNoCompletion} onChange={(event) => updateParam('noCompletion', event.target.checked ? '1' : '')} />
          {t('manager.checklists.onlyNoCompletion', 'Only without completed sessions')}
        </label>
      </Card>
      {notice && <div role="status" style={{ marginBottom: 12 }}>{notice}</div>}

      {state.status === 'loading' && <PageState message={t('manager.checklists.loading', 'Loading...')} variant="loading" />}
      {(state.status === 'unauthenticated' || state.status === 'notFound' || state.status === 'error') && (
        <PageState title={t('manager.checklists.title', 'Checklist analytics')} message={state.message} variant="error" />
      )}
      {state.status === 'loaded' && (
        <>
          {state.data.summary.completedSessions === 0 ? (
            <PageState
              message={t('manager.checklists.noSessions', 'No completed sessions in this period yet. Results appear here once an observer completes a training session.')}
              action={(
                <Button onClick={() => openWizard(null)} type="button">
                  {t('manager.checklists.scheduleSession', 'Schedule a session')}
                </Button>
              )}
            />
          ) : (
          <>
          <StatsGrid>
            <StatCard
              label={t('manager.checklists.lowPerformers', 'Low completion')}
              value={state.data.summary.lowCount}
              valueStyle={{ color: 'var(--color-danger)' }}
              trend={
                state.data.thresholds.low === null ? (
                  <span>
                    {t('manager.checklists.lowThresholdUnset', 'threshold not set')}{' '}
                    <span aria-label={t('manager.checklists.lowThresholdUnsetHint', 'The low-result threshold is not set by an administrator — "low" is decided by whether the session passed, not by a percentage')} title={t('manager.checklists.lowThresholdUnsetHint', 'The low-result threshold is not set by an administrator — "low" is decided by whether the session passed, not by a percentage')}>
                      ⓘ
                    </span>
                  </span>
                ) : (
                  t('manager.checklists.lowThresholdSub', '<{{threshold}}%', { threshold: state.data.thresholds.low })
                )
              }
            />
            <StatCard
              label={t('manager.checklists.highPerformers', 'High completion')}
              value={state.data.summary.highCount}
              valueStyle={{ color: 'var(--color-success)' }}
              trend={t('manager.checklists.highThresholdSub', '≥{{threshold}}%', { threshold: state.data.thresholds.high })}
            />
            <StatCard label={t('manager.checklists.noCompletion', 'No results in period')} value={state.data.summary.noCompletionCount} />
            <StatCard
              label={t('manager.checklists.averageScore', 'Average result')}
              value={`${state.data.summary.averagePercentage}%`}
              trend={state.data.summary.selfCompletedCount > 0 ? t('manager.checklists.selfCompletedSub', 'including self-completed: {{count}}', { count: state.data.summary.selfCompletedCount }) : undefined}
            />
          </StatsGrid>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))', gap: 16, margin: '20px 0' }}>
            <DistributionDonut distribution={state.data.distribution} t={t} />
            <TrendLine trend={state.data.trend} t={t} />
          </div>
          </>
          )}

          {state.data.departments.length > 0 && (
            <section aria-labelledby="manager-checklists-departments" style={{ marginBottom: 20 }}>
              <h2 id="manager-checklists-departments" style={{ fontSize: 16 }}>{t('manager.checklists.departmentsTitle', 'By department')}</h2>
              <DataTable
                columns={departmentColumns}
                density="dense"
                keyExtractor={(row) => row.departmentId}
                label={t('manager.checklists.departmentsTitle', 'By department')}
                responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${row.name}`, collapseLabel: (row) => `${t('courses.details')}: ${row.name}` }}
                rows={state.data.departments}
              />
            </section>
          )}

          <section aria-labelledby="manager-checklists-managers" style={{ marginBottom: 20 }}>
            <h2 id="manager-checklists-managers" style={{ fontSize: 16 }}>{t('manager.checklists.managersTitle', 'By manager')}</h2>
            <p style={{ color: 'var(--color-text-muted)' }}>{t('manager.checklists.managersHint', 'Both primary manager types are included. Overall employee totals count each person once.')}</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
              {(['csv', 'xlsx'] as const).map((format) => <Button key={format}
                aria-label={`${format === 'csv' ? t('manager.checklists.exportCsv', 'Download CSV') : t('manager.checklists.exportXlsx', 'Download Excel')}: ${t('manager.checklists.managersTitle', 'By manager')}`}
                onClick={() => void exportReport(format, 'managers')} size="sm" type="button" variant="secondary">
                {format === 'csv' ? t('manager.checklists.exportCsv', 'Download CSV') : t('manager.checklists.exportXlsx', 'Download Excel')}
              </Button>)}
            </div>
            <DataTable columns={managerColumns} density="dense" keyExtractor={(row) => row.managerId ?? 'unassigned'}
              label={t('manager.checklists.managersTitle', 'By manager')}
              emptyMessage={t('manager.checklists.employeesEmpty', 'No employees in scope for this period.')}
              responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${managerName(row)}`, collapseLabel: (row) => `${t('courses.details')}: ${managerName(row)}` }}
              rows={state.data.managers ?? []} />
          </section>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
            <Button onClick={() => void exportReport('csv')} size="sm" type="button" variant="secondary">{t('manager.checklists.exportCsv', 'Download CSV')}</Button>
            <Button onClick={() => void exportReport('xlsx')} size="sm" type="button" variant="secondary">{t('manager.checklists.exportXlsx', 'Download Excel')}</Button>
          </div>
          <DataTable
            columns={columns}
            density="dense"
            emptyMessage={searchQuery || onlyNoCompletion ? t('manager.checklists.employeesNoMatch', 'No employees match the filters.') : t('manager.checklists.employeesEmpty', 'No employees in scope for this period.')}
            onSortChange={(next) => {
              const params = new URLSearchParams(searchParams);
              params.set('sort', next.key);
              params.set('dir', next.direction === 'descending' ? 'desc' : 'asc');
              setSearchParams(params, { replace: true });
            }}
            sort={sort ?? undefined}
            keyExtractor={(row) => row.userId}
            label={t('manager.checklists.employeesTableLabel', 'Employees')}
            responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${employeeName(row)}`, collapseLabel: (row) => `${t('courses.details')}: ${employeeName(row)}` }}
            rows={rows}
            expansion={{
              expandedKeys,
              onChange: setExpandedKeys,
              render: (row) => <EmployeeSessionsDrilldown userId={row.userId} from={from} to={to} t={t} onMessage={setMessageTarget} />,
              expandLabel: (row) => t('manager.checklists.expand', 'View sessions') + ` — ${employeeName(row)}`,
              collapseLabel: (row) => t('manager.checklists.collapse', 'Hide sessions') + ` — ${employeeName(row)}`,
            }}
          />
        </>
      )}
      <ChecklistSessionWizard
        initialLearner={wizardLearner}
        onClose={() => setWizardOpen(false)}
        onCreated={() => setNotice(t('manager.checklists.sessionCreated', 'Session scheduled.'))}
        open={wizardOpen}
        t={t}
      />
      <MessageParticipantDialog
        onClose={() => setMessageTarget(null)}
        onSent={() => setNotice(t('admin.checklists.sessions.message.sent', 'Message sent.'))}
        session={messageTarget}
        t={t}
      />
    </Layout>
  );
}
