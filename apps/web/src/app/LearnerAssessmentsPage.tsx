import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { listMyAssessments } from '../shared/api/assessments.js';
import { listMyCourses } from '../shared/api/courses.js';
import type { AssessmentSummary } from '../shared/api/types.js';
import { AdminPageHeader } from '../shared/adminPage.js';
import { ButtonLink, CARD, GRID } from '../shared/portalUi.js';
import { renderLoadGate } from '../shared/listPage.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useUrlState } from '../shared/urlState.js';

type AssessmentRow = {
  assessment: Pick<AssessmentSummary, 'id' | 'title' | 'courseId' | 'mode' | 'maxAttempts' | 'passingScore'>;
  dueAt?: string | null;
  courseTitle: string;
  questionCount: number;
  attemptsUsed: number;
  inProgress?: boolean;
  pendingReview?: boolean;
  lastCompletedAttemptId?: string | null;
  bestPercentage: number | null;
  completed: boolean;
};

type LearnerAssessmentsData = { rows: AssessmentRow[] };

const COLORS = {
  surface: 'var(--color-surface)',
  soft: 'var(--color-surface-muted)',
  text: 'var(--color-text)',
  muted: 'var(--color-text-muted)',
  border: 'var(--color-border)',
  primary: 'var(--color-primary)',
  success: 'var(--color-success)',
  successSoft: 'var(--color-success-bg)',
  warning: 'var(--color-warning)',
  warningSoft: 'var(--color-warning-bg)',
  primarySoft: 'var(--color-accent-soft)',
};

function getAssessmentHref(assessmentId: string) {
  return `/learn/assessments/${encodeURIComponent(assessmentId)}`;
}

/** Only the tests of the person: without a course, of their courses, or given to them with a date. */
const isMine = (row: { assessment: { courseId: string | null }; dueAt?: string | null }, courses: ReadonlyMap<string, string>) =>
  !row.assessment.courseId || courses.has(row.assessment.courseId) || Boolean(row.dueAt);

type StatusFilter = 'all' | 'available' | 'completed' | 'inProgress' | 'pendingReview';

export function LearnerAssessmentsPage() {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useUrlState('q', '');
  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>('status', 'all');
  const [courseFilter, setCourseFilter] = useUrlState<string>('course', 'all');

  const { state: loadState } = useAsyncData<LearnerAssessmentsData>(
    async () => {
      const [assessments, coursesResult] = await Promise.all([listMyAssessments(), listMyCourses()]);
      const courseTitleById = new Map(coursesResult.items.map((course) => [course.id, course.title]));
      return { rows: assessments.filter((row) => isMine(row, courseTitleById)).map((row) => ({
        ...row, courseTitle: (row.assessment.courseId && courseTitleById.get(row.assessment.courseId)) || '',
      })) };
    },
    [t],
    { unauthenticated: t('assessments.sessionExpired'), error: t('assessments.loadError') },
  );

  const loginAction = <a href="/login">{t('login.navLink')}</a>;
  const learnerAction = <a href="/learn">{t('learner.navLink')}</a>;

  const courseOptions = useMemo(() => {
    if (loadState.status !== 'loaded') return [];
    const seen = new Map<string, string>();
    for (const row of loadState.data.rows) {
      if (row.assessment.courseId && !seen.has(row.assessment.courseId)) seen.set(row.assessment.courseId, row.courseTitle);
    }
    return [...seen.entries()];
  }, [loadState]);

  const filteredRows = useMemo(() => {
    if (loadState.status !== 'loaded') return [];
    const q = query.trim().toLowerCase();
    return loadState.data.rows.filter((row) => {
      const matchesQuery = !q || row.assessment.title.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' || (statusFilter === 'completed' && row.completed)
        || (statusFilter === 'inProgress' && row.inProgress) || (statusFilter === 'pendingReview' && row.pendingReview)
        || (statusFilter === 'available' && !row.completed && !row.inProgress && !row.pendingReview);
      const matchesCourse = courseFilter === 'all' || (courseFilter === 'standalone' ? row.assessment.courseId === null : row.assessment.courseId === courseFilter);
      return matchesQuery && matchesStatus && matchesCourse;
    });
  }, [loadState, query, statusFilter, courseFilter]);

  if (loadState.status !== 'loaded') {
    return renderLoadGate(loadState, t, { title: t('assessments.title'), loadingMessage: t('assessments.loading'), frame: 'plain', loginLink: loginAction, errorAction: learnerAction });
  }

  const chip = (text: string, tone: 'warn' | 'neutral' | 'ok') => (
    <span style={{ background: tone === 'warn' ? 'var(--color-warning-bg)' : tone === 'ok' ? 'var(--color-success-bg)' : 'var(--color-surface-muted)', borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 800 }}>{text}</span>
  );
  const field = { border: `1px solid ${COLORS.border}`, background: COLORS.surface, borderRadius: 10, padding: '9px 12px', width: 'auto', color: COLORS.text } as const;

  return (
    <>
      <AdminPageHeader
        eyebrow={t('portal.eyebrow')}
        subtitle={<>{t('portal.tests.subtitle')} <a href="/learn/assessment-reviews" style={{ textDecoration: 'underline' }}>{t('assessmentReview.title')}</a></>}
        title={t('portal.tests.title')}
      />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '0 0 16px', alignItems: 'center' }}>
        <input
          aria-label={t('assessments.searchPlaceholder')}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('assessments.searchPlaceholder')}
          style={{ ...field, flex: 1, minWidth: 220 }}
          type="search"
          value={query}
        />
        <select aria-label={t('assessments.filterAll')} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} style={field} value={statusFilter}>
          <option value="all">{t('assessments.filterAll')}</option>
          <option value="available">{t('assessments.filterAvailable')}</option>
          <option value="inProgress">{t('assessments.attemptsHistoryInProgress')}</option>
          <option value="pendingReview">{t('assessmentReview.pending')}</option>
          <option value="completed">{t('assessments.filterCompleted')}</option>
        </select>
        <select aria-label={t('assessments.filterAllCourses')} onChange={(e) => setCourseFilter(e.target.value)} style={field} value={courseFilter}>
          <option value="all">{t('assessments.filterAllCourses')}</option>
          <option value="standalone">{t('assessments.standalone.label')}</option>
          {courseOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </div>

      {filteredRows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16 }}>
          <strong>{t('assessments.empty')}</strong>
          <p style={{ color: COLORS.muted, margin: '8px 0 0' }}>{t('assessments.emptyHint')}</p>
        </div>
      ) : (
        <div style={GRID}>
          {filteredRows.map((row) => {
            const { assessment } = row;
            const survey = assessment.mode === 'survey';
            const taken = row.bestPercentage !== null || row.completed;
            const actionHref = getAssessmentHref(assessment.id) + (assessment.courseId === null || row.inProgress ? '/take' : '');
            const detailsHref = assessment.courseId ? getAssessmentHref(assessment.id) : row.lastCompletedAttemptId ? `/learn/attempts/${encodeURIComponent(row.lastCompletedAttemptId)}` : null;
            const canRetake = !survey && (assessment.maxAttempts == null || row.attemptsUsed < assessment.maxAttempts);
            const actionLabel = row.inProgress ? t('portal.tests.resume') : taken ? t('portal.tests.retake') : t('portal.tests.take');
            return (
              <article key={assessment.id} style={{ ...CARD, padding: 16, display: 'grid', gap: 10, alignContent: 'start' }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>{assessment.title}</h3>
                {row.courseTitle ? <span style={{ color: COLORS.muted, fontSize: 12 }}>{row.courseTitle}</span> : null}
                {survey ? <span style={{ color: COLORS.muted, fontSize: 12 }}>{t('assessments.survey.label')}</span> : null}
                {row.dueAt ? <span style={{ fontSize: 12 }}>{t('portal.tests.due', { date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short' }).format(new Date(row.dueAt)) })}</span> : null}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
                  {row.pendingReview ? chip(t('portal.tests.pending'), 'neutral')
                    : survey ? chip(row.completed ? t('portal.tests.answered') : t('portal.tests.notTaken'), row.completed ? 'ok' : 'neutral')
                      : row.bestPercentage !== null ? chip(t('portal.tests.best', { n: row.bestPercentage }), 'warn') : chip(t('portal.tests.notTaken'), 'neutral')}
                  {survey ? null : <span style={{ color: COLORS.muted }}>{t('portal.tests.passing', { n: assessment.passingScore })}</span>}
                </div>
                {(!row.completed || canRetake) && !row.pendingReview ? <ButtonLink block href={actionHref} primary>{actionLabel}</ButtonLink> : null}
                {detailsHref ? <a href={detailsHref} style={{ fontSize: 13, textAlign: 'center' }}>{t('portal.tests.details')}</a> : null}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
