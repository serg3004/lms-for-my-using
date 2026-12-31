import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { toCsv } from '../features/admin-users-import/importFile.js';
import { ApiClientError, apiRequest } from '../shared/apiClient.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { sendAssignmentReminders } from '../shared/api/assignmentActions.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { formatNullableDate } from '../shared/formatDate.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { renderLoadGate } from '../shared/listPage.js';
import { useRights } from '../shared/rights.js';
import { Button, Tabs } from '../shared/ui.js';
import { IssueCertificateWindow } from './certificates/IssueCertificateWindow.js';
import { averageScore, firstTryPassRate, type NeedHelp } from './admin-results/model.js';
import { filterAttempts, NO_ATTEMPT_FILTERS, ResultsAttempts, type AttemptFilters } from './admin-results/ResultsAttempts.js';
import { certificateNumber, ResultsCertificates } from './admin-results/ResultsCertificates.js';
import { ResultsCourses, type FieldFilter } from './admin-results/ResultsCourses.js';
import { ResultsOverview } from './admin-results/ResultsOverview.js';
import { downloadAssessmentResultsCsv, downloadResultsCsv, findCourseTitle, findUserLabel } from './admin-results/resultsExport.js';
import type { ResultsData } from './admin-results/types.js';
import { useResultsData } from './admin-results/useResultsData.js';
import { useUrlFilters, useUrlState } from '../shared/urlState.js';
import { afterConfirmation } from '../shared/api/confirmation.js';

type TabKey = 'overview' | 'attempts' | 'courses' | 'certificates';

/** «Экспорт» gives what the tab shows: certificates, the progress of the courses, or the attempts. */
function exportTab(tab: TabKey, data: ResultsData, filters: AttemptFilters, t: TFunction) {
  if (tab === 'courses') return downloadResultsCsv(data, t);
  if (tab !== 'certificates') return downloadAssessmentResultsCsv(filterAttempts(data, tab === 'attempts' ? filters : NO_ATTEMPT_FILTERS), data.users, t);
  const header = [t('admin.resultsView.certs.number', 'Number'), t('admin.results.col.learner', 'Learner'), t('admin.results.col.course', 'Course'), t('admin.results.col.issuedAt', 'Issued')];
  const rows = data.certificates.map((item) => [certificateNumber(item), findUserLabel(data.users, item.userId), item.course?.title ?? findCourseTitle(data.courses, item.courseId ?? ''), formatNullableDate(item.issuedAt, '—')]);
  downloadCsvFile(`certificates-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
}

/** The window «Выдать сертификат»: who and which course are chosen, then the server issues or refuses. */
function useIssueCertificate(data: ResultsData | undefined, reload: () => Promise<void>) {
  const { t } = useTranslation();
  const [courseId, setCourseId] = useState('');
  const [userId, setUserId] = useState('');
  const [state, setState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({ status: 'idle' });
  const [open, setOpen] = useState(false);
  const courses = data?.courses.filter((course) => course.status !== 'draft') ?? [];
  const course = courses.find((item) => item.id === courseId) ?? courses[0];
  const user = data?.users.find((item) => item.id === userId) ?? data?.users[0];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!course || !user) return;
    setState({ status: 'saving' });
    try {
      await apiRequest('/certificates', { method: 'POST', body: JSON.stringify({ organizationId: course.organizationId, courseId: course.id, userId: user.id }) });
      setState({ status: 'idle' });
      setOpen(false);
      await reload();
    } catch (error) {
      const issued = error instanceof ApiClientError && error.status === 409;
      setState({ status: 'error', message: issued ? t('admin.results.alreadyIssued', 'Certificate is already issued for this learner and course.') : t('admin.results.issueError', 'Unable to issue certificate.') });
    }
  }

  return {
    show: () => { setState({ status: 'idle' }); setOpen(true); },
    window: data ? (
      <IssueCertificateWindow
        courseId={course?.id ?? ''} courses={courses} onClose={() => setOpen(false)} onCourse={setCourseId} onSubmit={submit}
        onUser={setUserId} open={open} progressItems={data.progressItems} state={state} userId={user?.id ?? ''} users={data.users}
      />
    ) : null,
  };
}

function Tiles({ data }: { data: ResultsData }) {
  const { t } = useTranslation();
  const tiles = [
    [data.attempts.length, t('admin.resultsView.stats.attempts', 'Test attempts')],
    [`${averageScore(data.attempts)}%`, t('admin.resultsView.stats.average', 'Average score')],
    [`${firstTryPassRate(data.attempts)}%`, t('admin.resultsView.stats.firstTry', 'Passed on the first try')],
    [data.certificates.length, t('admin.resultsView.stats.certificates', 'Certificates issued')],
  ] as const;
  return (
    <div className="lib-kpis rs-kpis">
      {tiles.map(([value, label]) => <div className="lib-kpi" key={label}><b>{value}</b><span>{label}</span></div>)}
    </div>
  );
}

type BodyProps = { data: ResultsData; field: FieldFilter; reload: () => Promise<void> };

/** «Напомнить» in «Нужна помощь»: the open assignments of this course are reminded about. */
function useRemind(data: ResultsData, say: (text: string) => void) {
  const { t } = useTranslation();
  return async (row: NeedHelp) => {
    const ids = data.assignments.filter((item) => item.userId === row.userId && item.courseId === row.courseId && item.status === 'assigned').map((item) => item.id);
    if (ids.length === 0) return say(t('admin.resultsView.noOpenAssignment', 'The learner has no open assignment of this course to remind about.'));
    try {
      await sendAssignmentReminders(ids);
      say(t('admin.resultsView.reminded', 'Reminder sent.'));
    } catch {
      say(t('admin.resultsView.remindError', 'Could not send the reminder.'));
    }
  };
}

function ResultsBody({ data, field, reload }: BodyProps) {
  const { t } = useTranslation();
  const rights = useRights();
  const [tab, setTab] = useUrlState<TabKey>('tab', 'overview', ['overview', 'attempts', 'courses', 'certificates']);
  const [filters, setFilters] = useUrlFilters<AttemptFilters>(NO_ATTEMPT_FILTERS, '', 'q');
  const toast = useToast();
  const remind = useRemind(data, (text) => toast.show(text, 'info'));
  const issue = useIssueCertificate(data, reload);
  const tabs = [
    { key: 'overview', label: t('admin.resultsView.tab.overview', 'Overview') },
    { key: 'attempts', label: <>{t('admin.resultsView.tab.attempts', 'Attempts')} <em>{data.attempts.length}</em></> },
    { key: 'courses', label: t('admin.resultsView.tab.courses', 'Courses') },
    { key: 'certificates', label: <>{t('admin.resultsView.tab.certificates', 'Certificates')} <em>{data.certificates.length}</em></> },
  ];
  return (
    <div className="hd-page lr-page as-page rs-page">
      <AdminPageHeader
        eyebrow={t('admin.results.eyebrow', 'Analytics')}
        subtitle={t('admin.results.subtitle', 'How learners pass tests, take courses and get certificates.')}
        title={t('admin.results.title', 'Results')}
        action={
          <div className="admin-header-actions">
            <Button onClick={() => afterConfirmation(() => exportTab(tab, data, filters, t))} type="button" variant="secondary"><LineIcon name="download" size={18} /> {t('admin.results.export', 'Export')}</Button>
            {rights.issueCertificate ? <Button onClick={issue.show} type="button"><LineIcon name="award" size={18} /> {t('admin.results.issueCertTitle', 'Issue certificate')}</Button> : null}
          </div>
        }
      />
      <Tiles data={data} />
      <Tabs className="rs-tabs" idPrefix="results" label={t('admin.resultsView.tabsLabel', 'Results sections')} onChange={(key) => setTab(key as TabKey)} tabs={tabs} value={tab} />
      <div aria-labelledby={`results-tab-${tab}`} id="results-panel" role="tabpanel">
        {tab === 'overview' ? <ResultsOverview data={data} onRemind={rights.assign ? (row) => void remind(row) : undefined} onShowAttempts={(test) => { setFilters({ ...NO_ATTEMPT_FILTERS, test }); setTab('attempts'); }} /> : null}
        {tab === 'attempts' ? <ResultsAttempts data={data} filters={filters} onFilters={setFilters} /> : null}
        {tab === 'courses' ? <ResultsCourses data={data} field={field} /> : null}
        {tab === 'certificates' ? <ResultsCertificates data={data} reload={reload} say={(text) => toast.show(text, 'info')} /> : null}
      </div>
      {issue.window}
      {toast.node}
    </div>
  );
}

export function AdminResultsCertificatesPage() {
  const { t } = useTranslation();
  const [filters, onFilters] = useUrlState('field', '');
  const [groupBy, onGroupBy] = useUrlState('group', '');
  const { state, refresh } = useResultsData(filters, groupBy);
  const navItems: AdminNavItem[] = [{ label: t('admin.results.title', 'Results'), href: '/admin/results', isCurrent: true }];

  if (state.status !== 'loaded') {
    return renderLoadGate(state, t, { title: t('admin.results.title', 'Results'), loadingMessage: t('admin.results.loading', 'Loading results dashboard...') });
  }
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <ResultsBody data={state.data} field={{ filters, groupBy, onFilters, onGroupBy }} reload={refresh} />
    </AdminPageLayout>
  );
}
