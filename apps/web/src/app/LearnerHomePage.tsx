import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { formatDate } from '../shared/formatDate.js';

import { listFreeChecklists } from '../shared/api/checklists.js';
import type { FreeChecklistSummary } from '../shared/api/types.js';
import { getLearnerDashboardSummary } from '../shared/api/learnerDashboard.js';
import type { LearnerDashboardSummary } from '../shared/api/learnerDashboard.js';
import { useSession } from '../shared/session.js';
import { getReadableTitle } from '../shared/displayLabels.js';
import { getCourseLessonsHref } from '../shared/learnerRoutes.js';
import { AccountSwitcher } from '../shared/accountSwitcher.js';
import { Avatar, Card, PageState, SectionHeader } from '../shared/ui.js';
import { Bar, ButtonLink, CARD, CourseCard, GRID, PortalIcon } from '../shared/portalUi.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { PinnedChecklistStartButton } from './PinnedChecklistStartButton.js';
import { PinnedChecklistTiles } from './PinnedChecklistTiles.js';
import { averageProgress, loadPortalCourses, pickContinueCourse, type PortalCourse } from './portalCourses.js';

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
  const current = pickContinueCourse(courses);
  const done = courses.filter((course) => course.status === 'done').length;
  const overdue = courses.filter((course) => course.status === 'overdue').length;
  const inProgress = courses.length - done - overdue;
  const average = averageProgress(courses);
  const tiles = [
    { icon: 'bell' as const, tone: 'var(--color-primary)', value: inProgress, label: t('portal.status.progress') },
    { icon: 'bell' as const, tone: 'var(--color-danger)', value: overdue, label: t('portal.status.overdue') },
    { icon: 'check' as const, tone: 'var(--color-success)', value: done, label: t('portal.status.done') },
    { icon: 'ribbon' as const, tone: 'var(--color-warning)', value: data.certificatesCount, label: t('portal.home.certificates') },
  ];
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <>
      <section
        aria-label={t('portal.home.role')}
        style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', padding: '22px 24px', borderRadius: 20, color: '#fff', background: 'linear-gradient(120deg, #4f46e5, #7c3aed)', marginBottom: 20 }}
      >
        <Avatar decorative firstName={data.firstName} lastName={data.lastName || undefined} size="md" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 12, opacity: 0.85 }}>{t('portal.home.hello')}</div>
          <h1 style={{ margin: '2px 0', fontSize: 24, color: '#fff' }}>{[data.firstName, data.lastName].filter(Boolean).join(' ')}</h1>
          <div style={{ fontSize: 13, opacity: 0.85 }}>{t('portal.home.role')}</div>
        </div>
        <AccountSwitcher />
      </section>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 26 }}>
        <section aria-label={t('portal.home.overall')} style={{ ...CARD, flex: '1.6 1 320px', padding: 18, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ position: 'relative', width: 104, height: 104 }}>
              <svg aria-hidden="true" height="104" viewBox="0 0 104 104" width="104">
                <circle cx="52" cy="52" fill="none" r={radius} stroke="var(--color-surface-muted)" strokeWidth="9" />
                <circle cx="52" cy="52" fill="none" r={radius} stroke="var(--color-primary)" strokeDasharray={`${(average / 100) * circumference} ${circumference}`} strokeLinecap="round" strokeWidth="9" transform="rotate(-90 52 52)" />
              </svg>
              <strong style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 18 }}>{average}%</strong>
            </div>
            <div style={{ textAlign: 'right' }}>
              <strong style={{ display: 'block', fontSize: 15 }}>{t('portal.home.overall')}</strong>
              <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{t('portal.home.ofCourses', { done, total: courses.length })}</span>
            </div>
          </div>
          <div style={{ background: 'var(--color-accent-soft)', borderRadius: 14, padding: 14, display: 'grid', gap: 8 }}>
            <span style={{ color: 'color-mix(in srgb, var(--color-text-muted) 60%, var(--color-text))', fontSize: 12 }}>{t('portal.home.continueTitle')}</span>
            {current ? (
              <>
                <strong>{current.title}</strong>
                <Bar status={current.status} value={current.percentage} />
                {current.dueAt ? <span style={{ fontSize: 13, color: 'color-mix(in srgb, var(--color-text-muted) 60%, var(--color-text))' }}>{t('portal.due')} <span style={{ color: current.status === 'overdue' ? 'var(--color-danger)' : 'var(--color-text)', fontWeight: 700 }}>{formatDate(current.dueAt, undefined, { dateStyle: 'short' })}</span></span> : null}
                <ButtonLink block href={getCourseLessonsHref(current.id)} primary>{t('portal.continue')}</ButtonLink>
              </>
            ) : <span>{t('portal.home.nothingToContinue')}</span>}
          </div>
        </section>
        <div style={{ flex: '1 1 280px', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          {tiles.map((tile) => (
            <div key={tile.label} style={{ ...CARD, padding: 16, display: 'grid', gap: 6 }}>
              <span style={{ color: tile.tone }}><PortalIcon name={tile.icon} size={20} /></span>
              <strong style={{ fontSize: 26 }}>{tile.value}</strong>
              <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{tile.label}</span>
            </div>
          ))}
        </div>
      </div>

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
