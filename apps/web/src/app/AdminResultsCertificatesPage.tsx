import { AnalyticsFieldFilter } from '../features/user-fields/AnalyticsFieldFilter.js';
import type { LongreadCompletion } from '@lms/shared/longread-progress';
import { CompletionStatus } from '../features/longread-progress/CompletionRuntime.js';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { ApiClientError, apiRequest } from '../shared/apiClient.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { AdminCard, AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { Button, DataTable, Dialog, EmptyState, PageState, StatCard, StatsGrid, StatusBadge, Tabs, type Column } from '../shared/ui.js';
import { sendAssignmentReminders } from '../shared/api/assignmentActions.js';
import { needHelp, scoreBuckets, testStats } from './admin-results/model.js';
import { formatNullableDate } from '../shared/formatDate.js';
import type { PaginatedResponse } from '../shared/api/types.js';

type Course = { id: string; organizationId: string; title: string };
type User = { id: string; email: string; name: string | null };
type Assessment = { id: string; courseId: string; title: string; passingScore: number; status: string };
type Progress = { fieldLabel?: string; lesson?: { id: string; title: string } | null; longread?: LongreadCompletion; id: string; courseId: string; userId: string; status: string; score: number | null; completedAt: string | null };
type Certificate = { fieldLabel?: string; id: string; courseId: string; userId: string; issuedAt: string; status: string; validUntil?: string | null };
type AssessmentResult = { id: string; assessmentId: string; userId: string; score: number; maxScore: number; percentage: number; passed: boolean; completedAt: string | null };
type ReportUser = { id: string; firstName: string; lastName: string; email: string };
type ReportProgress = Omit<Progress, 'courseId' | 'userId'> & { course: { id: string; title: string }; user: ReportUser };
type ReportCertificate = Omit<Certificate, 'courseId' | 'userId'> & { course: { id: string; title: string }; user: ReportUser };
type OverdueAssignment = { fieldLabel?: string; id: string; dueAt: string; course: { id: string; title: string }; user: ReportUser | null; group: { id: string; name: string } | null };
type ReportsCounts = {
  progressTotal: number;
  progressCompletedTotal: number;
  progressAvgScore: number | null;
  certificatesIssuedTotal: number;
  overdueTotal: number;
};
type ReportsSummary = { fieldColumn?: string; progress: ReportProgress[]; certificates: ReportCertificate[]; overdueAssignments: OverdueAssignment[]; counts: ReportsCounts };

type AdminResultsData = {
  fieldColumn?: string;
  courses: Course[];
  users: User[];
  assessments: Assessment[];
  progressItems: Progress[];
  certificates: Certificate[];
  /** Stage 27.10: the attempts of every test, for the overview tab. */
  allResults: AssessmentResult[];
  /** Stage 27.10: open assignments, to remind a learner who needs help. */
  openAssignments: { id: string; userId: string | null; courseId: string }[];
  overdueAssignments: OverdueAssignment[];
  reportsCounts: ReportsCounts;
  selectedAssessmentId: string;
};

export function findCourseTitle(courses: Course[], courseId: string) {
  return courses.find((course) => course.id === courseId)?.title ?? courseId;
}

export function findUserLabel(users: User[], userId: string) {
  const user = users.find((item) => item.id === userId);
  return user?.name || user?.email || userId;
}

export function findUserEmail(users: User[], userId: string) {
  return users.find((item) => item.id === userId)?.email ?? '';
}

export function progressPercent(progress: Progress) {
  return progress.longread?.percentage ?? (progress.status === 'completed' ? 100 : (progress.score ?? 0));
}

export function serializeCsv(rows: string[][]) {
  return rows.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

export function buildProgressExportRows(courses: Course[], users: User[], progressItems: Progress[], t: TFunction, fieldColumn?: string) {
  const header = [
    t('admin.results.col.learner', 'Learner'),
    t('admin.results.col.course', 'Course'),
    t('admin.results.col.progress', 'Progress'),
    t('admin.results.col.score', 'Score'),
  ];
  const withLongreads = progressItems.some((progress) => !!progress.longread);
  if (withLongreads) header.push(t('longreadProgress.lesson'), t('longreadProgress.versionLabel'), t('longreadProgress.status'), t('longreadProgress.chapters'));
  if (fieldColumn) header.push(fieldColumn);
  const rows = progressItems.map((progress) => [
    findUserLabel(users, progress.userId),
    findCourseTitle(courses, progress.courseId),
    `${progressPercent(progress)}%`,
    progress.score != null ? `${progress.score}%` : '',
    ...(withLongreads ? [progress.lesson?.title ?? '', progress.longread ? String(progress.longread.version) : '', progress.longread ? t(progress.longread.completed ? 'longreadProgress.done' : 'longreadProgress.incomplete') : '', progress.longread?.chapters.map((chapter) => `${chapter.title ?? chapter.anchor}: ${t(chapter.completedAt ? 'longreadProgress.done' : 'longreadProgress.incomplete')}${chapter.reasons.length ? ` (${[...new Set(chapter.reasons.map((reason) => t(`longreadProgress.reasons.${reason.code}`, { count: reason.remainingSeconds ?? 0 })))].join('; ')})` : ''}`).join(' | ') ?? ''] : []),
    ...(fieldColumn ? [progress.fieldLabel ?? ''] : []),
  ]);
  if (fieldColumn) {
    // Custom labels are supplied by administrators and may start with a spreadsheet formula prefix.
    for (const row of [header, ...rows]) {
      const index = row.length - 1;
      if (/^[=+@-]/.test(row[index] ?? '')) row[index] = "'" + row[index];
    }
  }
  return [header, ...rows];
}

export function downloadResultsCsv(courses: Course[], users: User[], progressItems: Progress[], t: TFunction, fieldColumn?: string) {
  const lines = serializeCsv(buildProgressExportRows(courses, users, progressItems, t, fieldColumn));

  const blob = new Blob([lines], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `results-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildAssessmentResultsExportRows(results: AssessmentResult[], users: User[], t: TFunction): string[][] {
  const header = [
    t('admin.results.col.learner', 'Learner'),
    t('admin.results.col.score', 'Score'),
    t('admin.results.col.status', 'Status'),
    t('admin.results.col.date', 'Date'),
  ];
  const rows = results.map((result) => [
    findUserLabel(users, result.userId),
    `${result.score}/${result.maxScore} (${result.percentage}%)`,
    result.passed ? t('admin.results.passed', 'Passed') : t('admin.results.failed', 'Failed'),
    formatNullableDate(result.completedAt, '—'),
  ]);
  return [header, ...rows];
}

export function downloadAssessmentResultsCsv(results: AssessmentResult[], users: User[], t: TFunction) {
  const lines = serializeCsv(buildAssessmentResultsExportRows(results, users, t));

  const blob = new Blob([lines], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `assessment-results-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function downloadAssessmentResultsXlsx(results: AssessmentResult[], users: User[], t: TFunction) {
  const rows = buildAssessmentResultsExportRows(results, users, t);
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  const worksheet = workbook.addWorksheet('Results');
  worksheet.addRows(rows);
  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `assessment-results-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AdminResultsCertificatesPage() {
  const { t } = useTranslation();
  const [fieldFilters, setFieldFilters] = useState('');
  const [groupByField, setGroupByField] = useState('');
  const [courseId, setCourseId] = useState('');
  const [userId, setUserId] = useState('');
  const [assessmentId, setAssessmentId] = useState('');
  const [assessmentAttemptId, setAssessmentAttemptId] = useState('');
  const [submitState, setSubmitState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({ status: 'idle' });
  const [tab, setTab] = useState<'overview' | 'attempts' | 'courses' | 'certificates'>('overview');
  const [issueOpen, setIssueOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const navItems: AdminNavItem[] = [
    { label: t('admin.results.title', 'Results'), href: '/admin/results', isCurrent: true },
  ];

  const { state: loadState, reload: loadData } = useAsyncData<AdminResultsData>(
    async () => {
      const params = new URLSearchParams();
      if (fieldFilters) params.set('fieldFilters', fieldFilters);
      if (groupByField) params.set('groupByField', groupByField);
      const [{ items: courses }, { items: users }, assessments, reports] = await Promise.all([
        apiRequest<PaginatedResponse<Course>>('/courses?pageSize=200'),
        apiRequest<PaginatedResponse<User>>('/users?pageSize=200'),
        apiRequest<Assessment[]>('/assessments'),
        apiRequest<ReportsSummary>(params.size ? `/reports/summary?${params}` : '/reports/summary'),
      ]);
      const progressItems = reports.progress.map((item) => ({ ...item, courseId: item.course.id, userId: item.user.id }));
      const certificates = reports.certificates.map((item) => ({ ...item, courseId: item.course.id, userId: item.user.id }));
      const selectedAssessmentId = assessmentId || assessments[0]?.id || '';
      const perTest = await Promise.all(assessments.slice(0, 30).map(async (assessment) => [assessment.id, await apiRequest<AssessmentResult[]>(`/assessments/${encodeURIComponent(assessment.id)}/results`).catch(() => [] as AssessmentResult[])] as const));
      const allResults = perTest.flatMap(([, list]) => list);
      const { items: assignmentItems } = await apiRequest<PaginatedResponse<{ id: string; userId: string | null; courseId: string; status: string }>>('/assignments?pageSize=200').catch(() => ({ items: [] as { id: string; userId: string | null; courseId: string; status: string }[] }));
      const openAssignments = assignmentItems.filter((item) => item.status === 'assigned').map(({ id, userId, courseId }) => ({ id, userId, courseId }));

      return {
        courses,
        users,
        assessments,
        progressItems,
        certificates,
        overdueAssignments: reports.overdueAssignments,
        reportsCounts: reports.counts,
        fieldColumn: reports.fieldColumn,
        allResults,
        openAssignments,
        selectedAssessmentId,
      };
    },
    [fieldFilters, groupByField, t],
    {
      unauthenticated: t('admin.results.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.results.loadError', 'Unable to load results dashboard.'),
    },
  );

  useEffect(() => {
    if (loadState.status === 'loaded') {
      setCourseId((current) => current || loadState.data.courses[0]?.id || '');
      setUserId((current) => current || loadState.data.users[0]?.id || '');
      setAssessmentId((current) => current || loadState.data.selectedAssessmentId);
    }
  }, [loadState]);

  const selectedCourse = useMemo(() => {
    return loadState.status === 'loaded' ? loadState.data.courses.find((course) => course.id === courseId) : undefined;
  }, [courseId, loadState]);

  function handleAssessmentChange(nextAssessmentId: string) {
    setAssessmentId(nextAssessmentId);
    setSubmitState({ status: 'idle' });
  }

  async function issueCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedCourse || !userId) {
      return;
    }

    setSubmitState({ status: 'saving' });

    try {
      await apiRequest<Certificate>('/certificates', {
        method: 'POST',
        body: JSON.stringify({
          organizationId: selectedCourse.organizationId,
          courseId: selectedCourse.id,
          userId,
          assessmentAttemptId: assessmentAttemptId.trim() || undefined,
        }),
      });
      setAssessmentAttemptId('');
      setSubmitState({ status: 'idle' });
      setIssueOpen(false);
      await loadData();
    } catch (error) {
      const message =
        error instanceof ApiClientError && error.status === 409
          ? t('admin.results.alreadyIssued', 'Certificate is already issued for this learner and course.')
          : t('admin.results.issueError', 'Unable to issue certificate.');
      setSubmitState({ status: 'error', message });
    }
  }

  if (loadState.status === 'loading') {
    return (
      <main className="admin-state">
        <PageState message={t('admin.results.loading', 'Loading results dashboard...')} variant="loading" />
      </main>
    );
  }

  if (loadState.status === 'unauthenticated') {
    return (
      <main className="admin-state">
        <PageState
          title={t('admin.results.title', 'Results')}
          message={loadState.message}
          variant="error"
          action={<a href="/login">{t('login.navLink')}</a>}
        />
      </main>
    );
  }

  if (loadState.status === 'error' || loadState.status === 'notFound') {
    return (
      <main className="admin-state">
        <PageState title={t('admin.results.title', 'Results')} message={loadState.message} variant="error" />
      </main>
    );
  }

  const selectedResults = loadState.data.allResults.filter((result) => result.assessmentId === assessmentId);
  const buckets = scoreBuckets(loadState.data.allResults);
  const maxBucket = Math.max(1, ...buckets);
  const stats = testStats(loadState.data.assessments, loadState.data.allResults);
  const helpRows = needHelp(loadState.data.assessments, loadState.data.allResults);

  async function remindLearner(learnerId: string, learnerCourseId: string) {
    const ids = loadState.status === 'loaded' ? loadState.data.openAssignments.filter((item) => item.userId === learnerId && item.courseId === learnerCourseId).map((item) => item.id) : [];
    if (ids.length === 0) {
      setNotice(t('admin.resultsView.noOpenAssignment', 'The learner has no open assignment of this course to remind about.'));
      return;
    }
    try {
      await sendAssignmentReminders(ids);
      setNotice(t('admin.resultsView.reminded', 'Reminder sent.'));
    } catch {
      setNotice(t('admin.resultsView.remindError', 'Could not send the reminder.'));
    }
  }

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <AdminPageHeader
        eyebrow={t('admin.results.eyebrow', 'Analytics')}
        title={t('admin.results.title', 'Results')}
        subtitle={t('admin.results.subtitle', 'Review learner progress, assessment results, and issue certificates.')}
        action={
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a className="admin-btn admin-btn--secondary" href="/admin/results/courses">{t('courseAnalytics.title', 'Course analytics')}</a>
            <button className="admin-btn admin-btn--secondary" onClick={() => setIssueOpen(true)} type="button">{t('admin.results.issueCertTitle', 'Issue certificate')}</button>
            <button
              className="admin-btn admin-btn--primary"
              disabled={loadState.data.progressItems.length === 0}
              onClick={() => downloadResultsCsv(loadState.data.courses, loadState.data.users, loadState.data.progressItems, t, loadState.data.fieldColumn)}
              type="button"
            >
              {t('admin.results.export', 'Export CSV')}
            </button>
          </div>
        }
      />

      {(() => {
        const counts = loadState.data.reportsCounts;
        const avgCompletion =
          counts.progressTotal > 0 ? Math.round((counts.progressCompletedTotal / counts.progressTotal) * 100) : 0;
        const avgScore = counts.progressAvgScore != null ? Math.round(counts.progressAvgScore) : null;
        const issuedCertificates = counts.certificatesIssuedTotal;
        const overdueCount = counts.overdueTotal;

        return (
          <StatsGrid>
            <StatCard label={t('admin.results.stats.avgCompletion', 'Avg. completion')} value={`${avgCompletion}%`} />
            <StatCard label={t('admin.results.stats.avgScore', 'Avg. score')} value={avgScore != null ? `${avgScore}%` : '—'} />
            <StatCard label={t('admin.results.stats.certificates', 'Certificates issued')} value={issuedCertificates} />
            <StatCard label={t('admin.resultsView.stats.overdue', 'Overdue assignments')} value={overdueCount} />
          </StatsGrid>
        );
      })()}

      <AnalyticsFieldFilter value={fieldFilters} onChange={setFieldFilters} groupBy={groupByField} onGroupBy={setGroupByField} />

      <Tabs
        idPrefix="results"
        label={t('admin.resultsView.tabsLabel', 'Results sections')}
        onChange={(key) => setTab(key as typeof tab)}
        tabs={[
          { key: 'overview', label: t('admin.resultsView.tab.overview', 'Overview') },
          { key: 'attempts', label: `${t('admin.resultsView.tab.attempts', 'Attempts')} (${loadState.data.allResults.length})` },
          { key: 'courses', label: t('admin.resultsView.tab.courses', 'Courses') },
          { key: 'certificates', label: `${t('admin.resultsView.tab.certificates', 'Certificates')} (${loadState.data.certificates.length})` },
        ]}
        value={tab}
      />
      {notice && <p className="as-notice as-notice--ok" role="status">{notice}</p>}
      <div aria-labelledby={`results-tab-${tab}`} id="results-panel" role="tabpanel">
        {tab === 'overview' && (
          <section className="rs-overview">
            <AdminCard>
              <h2>{t('admin.resultsView.histogramTitle', 'Score distribution')}</h2>
              <p className="admin-form__hint">{t('admin.resultsView.histogramHint', 'All attempts of all tests. Red: below the passing score of 70%.')}</p>
              <div aria-label={t('admin.resultsView.histogramTitle', 'Score distribution')} className="rs-hist" role="img">
                {buckets.map((count, index) => (
                  <span key={index} title={`${index * 10}–${index === 9 ? 100 : index * 10 + 9}%: ${count}`}>
                    <b>{count}</b>
                    <i className={index < 7 ? 'rs-hist__low' : undefined} style={{ height: `${Math.max(3, Math.round((count / maxBucket) * 140))}px` }} />
                    <em>{index * 10}</em>
                  </span>
                ))}
              </div>
            </AdminCard>
            <AdminCard>
              <h2>{t('admin.resultsView.testsTitle', 'Tests')}</h2>
              <DataTable<ReturnType<typeof testStats>[number]>
                label={t('admin.resultsView.testsTitle', 'Tests')}
                columns={[
                  { key: 'test', label: t('admin.resultsView.col.test', 'Test'), priority: 'primary', render: (row) => <>{row.assessment.title}<small className="as-due">{t('admin.resultsView.passingScore', 'passing score {{score}}%', { score: row.assessment.passingScore })}</small></> },
                  { key: 'course', label: t('admin.results.col.course', 'Course'), priority: 'secondary', render: (row) => findCourseTitle(loadState.data.courses, row.assessment.courseId) },
                  { key: 'attempts', label: t('admin.resultsView.col.attempts', 'Attempts'), priority: 'secondary', render: (row) => row.attempts },
                  { key: 'average', label: t('admin.resultsView.col.average', 'Average score'), priority: 'secondary', render: (row) => `${row.average}%` },
                  { key: 'pass', label: t('admin.resultsView.col.passRate', 'Passed'), priority: 'secondary', render: (row) => `${row.passRate}%` },
                  { key: 'open', label: '', priority: 'primary', render: (row) => <Button onClick={() => { handleAssessmentChange(row.assessment.id); setTab('attempts'); }} type="button" variant="secondary">{t('admin.resultsView.showAttempts', 'Attempts')}</Button> },
                ] satisfies Column<ReturnType<typeof testStats>[number]>[]}
                rows={stats}
                keyExtractor={(row) => row.assessment.id}
                responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${row.assessment.title}`, collapseLabel: (row) => `${t('courses.details')}: ${row.assessment.title}` }}
                emptyMessage={t('admin.results.noAssessments', 'No assessments found.')}
              />
            </AdminCard>
            <AdminCard>
              <h2>{t('admin.resultsView.needHelpTitle', 'Needs help')}</h2>
              <p className="admin-form__hint">{t('admin.resultsView.needHelpHint', 'The latest attempt is not passed.')}</p>
              {helpRows.length === 0 ? <EmptyState message={t('admin.resultsView.needHelpEmpty', 'All latest attempts are passed.')} /> : (
                <ul className="rs-help">
                  {helpRows.map((row) => (
                    <li key={row.userId}>
                      <span><b>{findUserLabel(loadState.data.users, row.userId)}</b><small className="as-due">{t('admin.resultsView.needHelpLine', 'failed attempts: {{failed}}, last score {{score}}%', { failed: row.failed, score: row.lastPercentage })}</small></span>
                      <Button onClick={() => void remindLearner(row.userId, row.courseId)} type="button" variant="secondary">{t('admin.resultsView.remind', 'Remind')}</Button>
                    </li>
                  ))}
                </ul>
              )}
            </AdminCard>
          </section>
        )}
        {tab === 'attempts' && (
          <section className="admin-results-secondary">
        <AdminCard>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <h2>{t('admin.results.assessmentResultsTitle', 'Assessment results')}</h2>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="admin-btn"
                type="button"
                disabled={selectedResults.length === 0}
                onClick={() => downloadAssessmentResultsCsv(selectedResults, loadState.data.users, t)}
              >
                {t('admin.results.exportCsv', 'Export CSV')}
              </button>
              <button
                className="admin-btn"
                type="button"
                disabled={selectedResults.length === 0}
                onClick={() => void downloadAssessmentResultsXlsx(selectedResults, loadState.data.users, t)}
              >
                {t('admin.results.exportXlsx', 'Export Excel')}
              </button>
            </div>
          </div>
          {loadState.data.assessments.length === 0 ? (
            <EmptyState message={t('admin.results.noAssessments', 'No assessments found.')} />
          ) : (
            <>
              <label>
                {t('admin.results.assessment', 'Assessment')}
                <select value={assessmentId} onChange={(event) => handleAssessmentChange(event.target.value)}>
                  {loadState.data.assessments.map((assessment) => (
                    <option key={assessment.id} value={assessment.id}>
                      {assessment.title}
                    </option>
                  ))}
                </select>
              </label>
              <DataTable<AssessmentResult>
                label={t('admin.resultsView.assessmentReport', 'Assessment results')}
                columns={[
                  { key: 'learner', label: t('admin.results.col.learner', 'Learner'), priority: 'primary', render: (r) => findUserLabel(loadState.data.users, r.userId) },
                  { key: 'score', label: t('admin.results.col.score', 'Score'), priority: 'secondary', render: (r) => `${r.score}/${r.maxScore} · ${r.percentage}%` },
                  { key: 'status', label: t('admin.results.col.status', 'Status'), priority: 'primary', render: (r) => <StatusBadge tone={r.passed ? 'success' : 'danger'}>{r.passed ? t('admin.results.passed', 'Passed') : t('admin.results.failed', 'Failed')}</StatusBadge> },
                ] satisfies Column<AssessmentResult>[]}
                rows={selectedResults}
                keyExtractor={(r) => r.id}
                responsiveDetails={{ label: t('courses.details'), expandLabel: (r) => `${t('courses.details')}: ${findUserLabel(loadState.data.users, r.userId)}`, collapseLabel: (r) => `${t('courses.details')}: ${findUserLabel(loadState.data.users, r.userId)}` }}
                emptyMessage={t('admin.results.noResults', 'No assessment results found.')}
              />
            </>
          )}
        </AdminCard>
          </section>
        )}
        {tab === 'courses' && (
          <>
      <DataTable<Progress>
        label={t('admin.resultsView.progressReport', 'Learner progress')}
        columns={[
          ...(loadState.data.fieldColumn ? [{
            key: 'userField', label: loadState.data.fieldColumn, priority: 'primary' as const,
            render: (row: Progress) => row.fieldLabel || '—',
          }] : []),
          {
            key: 'learner',
            priority: 'primary',
            label: t('admin.results.col.learner', 'Learner'),
            render: (p) => (
              <>
                <div className="td-title">{findUserLabel(loadState.data.users, p.userId)}</div>
                <div className="td-meta">{findUserEmail(loadState.data.users, p.userId)}</div>
              </>
            ),
          },
          { key: 'course', label: t('admin.results.col.course', 'Course'), priority: 'secondary', render: (p) => <>{findCourseTitle(loadState.data.courses, p.courseId)}{p.longread && p.lesson && <p>{p.lesson.title}</p>}</> },
          {
            key: 'progress',
            priority: 'primary',
            label: t('admin.results.col.progress', 'Progress'),
            render: (p) => (
              <div className="admin-results-bar">
                <span className="admin-results-bar__track">
                  <span className="admin-results-bar__fill" style={{ width: `${progressPercent(p)}%` }} />
                </span>
                <span className="admin-results-bar__value">{progressPercent(p)}%</span>
              </div>
            ),
          },
          {
            key: 'score',
            priority: 'secondary',
            label: t('admin.results.col.score', 'Score'),
            render: (p) =>
              p.score != null ? (
                <StatusBadge tone={p.longread ? 'neutral' : p.score >= 70 ? 'success' : 'danger'}>{`${p.score}%`}</StatusBadge>
              ) : (
                <StatusBadge>—</StatusBadge>
              ),
          },
        ] satisfies Column<Progress>[]}
        rows={loadState.data.progressItems}
        keyExtractor={(p) => p.id}
        responsiveDetails={{ label: t('courses.details'), expandLabel: (p) => `${t('courses.details')}: ${findUserLabel(loadState.data.users, p.userId)}`, collapseLabel: (p) => `${t('courses.details')}: ${findUserLabel(loadState.data.users, p.userId)}` }}
        emptyMessage={t('admin.results.noProgress', 'No progress records found.')}
      />

      {loadState.data.progressItems.filter((item) => !!item.longread).map((item) => <details key={item.id} data-longread-progress className="admin-card" style={{ marginBlock: 16, minWidth: 0 }}>
        <summary style={{ minHeight: 44, overflowWrap: 'anywhere', whiteSpace: 'normal' }}>{findUserLabel(loadState.data.users, item.userId)} · {findCourseTitle(loadState.data.courses, item.courseId)} · {item.lesson?.title ?? ''} · {t('longreadProgress.versionLabel')} {item.longread!.version}</summary>
        <CompletionStatus completion={item.longread!} report />
      </details>)}

            <section className="admin-results-reports">
        <AdminCard>
          <h2>{t('admin.resultsView.overdueReport', 'Overdue assignments')}</h2>
          <DataTable<OverdueAssignment>
            label={t('admin.resultsView.overdueReport', 'Overdue assignments')}
            columns={[
              { key: 'target', label: t('admin.resultsView.col.learnerOrGroup', 'Learner or group'), priority: 'primary', render: (item) => item.user ? `${item.user.firstName} ${item.user.lastName}`.trim() || item.user.email : item.group?.name ?? '—' },
              { key: 'course', label: t('admin.results.col.course', 'Course'), priority: 'primary', render: (item) => item.course.title },
              { key: 'due', label: t('admin.resultsView.col.dueDate', 'Due date'), priority: 'secondary', render: (item) => formatNullableDate(item.dueAt, '—') },
            ] satisfies Column<OverdueAssignment>[]}
            rows={loadState.data.overdueAssignments}
            keyExtractor={(item) => item.id}
            responsiveDetails={{ label: t('courses.details'), expandLabel: (item) => `${t('courses.details')}: ${item.course.title}`, collapseLabel: (item) => `${t('courses.details')}: ${item.course.title}` }}
            emptyMessage={t('admin.resultsView.noOverdue', 'There are no overdue assignments.')}
          />
        </AdminCard>
            </section>
          </>
        )}
        {tab === 'certificates' && (
          <section className="admin-results-reports">
        <AdminCard>
          <h2>{t('admin.resultsView.certificatesReport', 'Issued certificates')}</h2>
          <DataTable<Certificate>
            label={t('admin.resultsView.certificatesReport', 'Issued certificates')}
            columns={[
              { key: 'learner', label: t('admin.results.col.learner', 'Learner'), priority: 'primary', render: (item) => findUserLabel(loadState.data.users, item.userId) },
              { key: 'course', label: t('admin.results.col.course', 'Course'), priority: 'primary', render: (item) => findCourseTitle(loadState.data.courses, item.courseId) },
              { key: 'date', label: t('admin.results.col.date', 'Date'), priority: 'secondary', render: (item) => formatNullableDate(item.issuedAt, '—') },
              { key: 'valid', label: t('admin.resultsView.col.validUntil', 'Valid until'), priority: 'secondary', render: (item) => item.validUntil ? formatNullableDate(item.validUntil, '—') : t('admin.resultsView.noExpiry', 'No expiry') },
              { key: 'status', label: t('admin.results.col.status', 'Status'), priority: 'secondary', render: (item) => <StatusBadge tone={item.status === 'expired' ? 'danger' : 'success'}>{item.status === 'expired' ? t('admin.resultsView.certExpired', 'Expired') : t('admin.resultsView.certIssued', 'Issued')}</StatusBadge> },
            ] satisfies Column<Certificate>[]}
            rows={loadState.data.certificates}
            keyExtractor={(item) => item.id}
            responsiveDetails={{ label: t('courses.details'), expandLabel: (item) => `${t('courses.details')}: ${findUserLabel(loadState.data.users, item.userId)}`, collapseLabel: (item) => `${t('courses.details')}: ${findUserLabel(loadState.data.users, item.userId)}` }}
            emptyMessage={t('admin.resultsView.noCertificates', 'No certificates have been issued yet.')}
          />
        </AdminCard>
          </section>
        )}
      </div>

      <Dialog labelledBy="results-issue-title" onClose={() => setIssueOpen(false)} open={issueOpen}>
        <h2 id="results-issue-title">{t('admin.results.issueCertTitle', 'Issue certificate')}</h2>
        {loadState.data.courses.length === 0 || loadState.data.users.length === 0 ? (
          <EmptyState message={t('admin.results.noData', 'Create at least one course and user before issuing certificates.')} />
        ) : (
            <form onSubmit={issueCertificate}>
              <label>
                {t('admin.results.course', 'Course')}
                <select value={courseId} onChange={(event) => setCourseId(event.target.value)}>
                  {loadState.data.courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('admin.results.learner', 'Learner')}
                <select value={userId} onChange={(event) => setUserId(event.target.value)}>
                  {loadState.data.users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name || user.email}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('admin.results.attemptId', 'Assessment attempt ID')}
                <input value={assessmentAttemptId} onChange={(event) => setAssessmentAttemptId(event.target.value)} />
              </label>
              {submitState.status === 'error' ? <p role="alert">{submitState.message}</p> : null}
              <button type="submit" disabled={submitState.status === 'saving'}>
                {submitState.status === 'saving'
                  ? t('admin.results.issuing', 'Issuing...')
                  : t('admin.results.issue', 'Issue certificate')}
              </button>
            </form>
        )}
      </Dialog>
    </AdminPageLayout>
  );
}
