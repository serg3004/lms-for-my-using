import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { formatDate } from '../shared/formatDate.js';

import { listFreeChecklists } from '../shared/api/checklists.js';
import type { FreeChecklistSummary } from '../shared/api/types.js';
import { getLearnerDashboardSummary } from '../shared/api/learnerDashboard.js';
import type { LearnerDashboardSummary } from '../shared/api/learnerDashboard.js';
import { useSession } from '../shared/session.js';
import { getReadableTitle } from '../shared/displayLabels.js';
import { Card, PageState, SectionHeader } from '../shared/ui.js';
import { CourseCard, GRID } from '../shared/portalUi.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { PinnedChecklistStartButton } from './PinnedChecklistStartButton.js';
import { PinnedChecklistTiles } from './PinnedChecklistTiles.js';
import { loadPortalCourses, type PortalCourse } from '../shared/portalCourses.js';
import { PortalHero } from './PortalHero.js';
import { PortalOverview } from './PortalOverview.js';

type DeadlineItem = {
  id: string;
  title: string;
  dueAt: string;
  isOverdue: boolean;
};

type ActivityItem = {
  key: string;
  date: string;
  message: string;
};

type DashboardData = {
  firstName: string;
  lastName: string;
  courses: PortalCourse[];
  certificatesCount: number;
  upcomingDeadlines: DeadlineItem[];
  recentActivity: ActivityItem[];
  // PR 354: optional so a failed catalog request (or an older payload) just hides the tiles.
  pinnedChecklists?: FreeChecklistSummary[];
};

export function buildPriorityDeadlines(
  deadlines: LearnerDashboardSummary['upcomingDeadlines'],
  now = new Date(),
): DeadlineItem[] {
  const nowIso = now.toISOString();

  return deadlines.map((item) => ({
    id: item.id,
    title: getReadableTitle(item.courseTitle, item.id),
    dueAt: item.dueAt,
    isOverdue: item.dueAt < nowIso,
  }));
}

function buildRecentActivity(summary: LearnerDashboardSummary, t: TFunction): ActivityItem[] {
  return summary.recentActivity.map((item) => ({
    key: `${item.type === 'lesson_completed' ? 'lesson' : 'certificate'}-${item.id}`,
    date: item.date,
    message: t(
      item.type === 'lesson_completed'
        ? 'learner.dashboard.recentActivity.lessonCompleted'
        : 'learner.dashboard.recentActivity.certificateIssued',
      { title: getReadableTitle(item.courseTitle, item.id) },
    ),
  }));
}

export function LearnerHomePage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();

  const { state: loadState } = useAsyncData<DashboardData>(
    async () => {
      const [summary, free, courses] = await Promise.all([getLearnerDashboardSummary(), listFreeChecklists().catch(() => [] as FreeChecklistSummary[]), loadPortalCourses()]);

      return {
        firstName: currentUser!.firstName,
        lastName: currentUser!.lastName ?? '',
        courses,
        certificatesCount: summary.certificatesCount,
        upcomingDeadlines: buildPriorityDeadlines(summary.upcomingDeadlines),
        recentActivity: buildRecentActivity(summary, t),
        pinnedChecklists: free.filter((checklist) => checklist.pinned),
      };
    },
    [currentUser, t],
    { unauthenticated: t('portal.home.sessionExpired'), error: t('portal.home.loadError') },
  );

  if (loadState.status === 'loading') {
    return <PageState message={t('portal.home.loading')} variant="loading" />;
  }

  if (loadState.status === 'unauthenticated') {
    return (
      <PageState
        message={loadState.message}
        variant="error"
        action={<a href="/login">{t('login.navLink')}</a>}
      />
    );
  }

  if (loadState.status === 'notFound' || loadState.status === 'error') {
    return <PageState message={loadState.message} variant="error" />;
  }

  const { data } = loadState;
  const { courses } = data;
  return (
    <>
      <PortalHero firstName={data.firstName} lastName={data.lastName} />
      <PortalOverview certificates={data.certificatesCount} courses={data.courses} />

      <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>{t('portal.home.myCourses')}</h2>
      {courses.length === 0 ? <p style={{ color: 'var(--color-text-muted)' }}>{t('portal.home.noCourses')}</p> : (
        <div style={GRID}>{courses.map((course) => <CourseCard course={course} key={course.id} />)}</div>
      )}

      <PinnedChecklistTiles
        items={data.pinnedChecklists ?? []}
        title={t('learner.dashboard.pinnedChecklists.title')}
        action={(item) => <PinnedChecklistStartButton item={item} />}
      />

      <div style={{ display: 'grid', gap: 32, marginTop: 32 }}>
        <div>
          <SectionHeader title={t('learner.dashboard.upcomingDeadlines.title')} />
          {data.upcomingDeadlines.length === 0 ? (
            <p style={{ color: 'var(--color-text-muted)' }}>{t('learner.dashboard.upcomingDeadlines.empty')}</p>
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {data.upcomingDeadlines.map((item) => (
                <Card compact key={item.id} style={item.isOverdue ? { borderColor: 'var(--color-danger)', background: 'var(--color-danger-bg)' } : undefined}>
                  <a href={`/learn/assignments/${encodeURIComponent(item.id)}`}>{item.title}</a>
                  <div style={{ marginTop: 4, fontSize: 13, color: item.isOverdue ? 'var(--color-danger)' : 'var(--color-text-muted)', fontWeight: item.isOverdue ? 700 : undefined }}>
                    {t(item.isOverdue ? 'learner.dashboard.upcomingDeadlines.overdueLabel' : 'learner.dashboard.upcomingDeadlines.dueLabel', { date: formatDate(item.dueAt) })}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
        <div>
          <SectionHeader title={t('learner.dashboard.recentActivity.title')} />
          {data.recentActivity.length === 0 ? (
            <p style={{ color: 'var(--color-text-muted)' }}>{t('learner.dashboard.recentActivity.empty')}</p>
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {data.recentActivity.map((item) => (
                <Card compact key={item.key}>
                  <div>{item.message}</div>
                  <div style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginTop: '4px' }}>{formatDate(item.date)}</div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
