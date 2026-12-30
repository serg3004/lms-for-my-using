import { CourseRatingCard } from '../features/course-feedback/CourseRatingCard.js';
import { useTranslation } from 'react-i18next';
import { RichText } from '../shared/RichText.js';
import { AdminPageHeader } from '../shared/adminPage.js';

import { listAssignments } from '../shared/api/assignments.js';
import { getCourse, getCourseLock, type CourseLockState } from '../shared/api/courses.js';
import { listLessons } from '../shared/api/lessons.js';
import { listProgress } from '../shared/api/progress.js';
import type { CourseSummary, LessonSummary } from '../shared/api/types.js';
import { useSession } from '../shared/session.js';
import { PageState } from '../shared/ui.js';
import { CourseFacts } from './learner-course/CourseFacts.js';
import { CourseLockWindow } from './learner-course/CourseLockWindow.js';
import { CourseOverview } from './learner-course/CourseOverview.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type LearnerCourseDetailData = {
  course: CourseSummary;
  lessons: LessonSummary[];
  completedLessonIds: Set<string>;
  dueAt: string | null;
  /** Stage 27.6: null when the lock state could not be read; the server still refuses progress on a closed course. */
  lock: CourseLockState | null;
};

export function LearnerCourseDetailPage({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();

  const { state: loadState } = useAsyncData<LearnerCourseDetailData>(
    async () => {
      const [course, lessonsAll, { items: progressList }, assignmentsRes, lock] = await Promise.all([
        getCourse(courseId),
        listLessons(courseId),
        listProgress({ pageSize: 200 }),
        listAssignments({ pageSize: 50 }).catch(() => ({ items: [] as import('../shared/api/types.js').AssignmentSummary[] })),
        getCourseLock(courseId).catch(() => null),
      ]);
      const assignments = assignmentsRes.items;

      const lessons = lessonsAll
        .filter((l) => l.status === 'published')
        .sort((a, b) => a.order - b.order);

      const completedLessonIds = new Set(
        progressList
          .filter(
            (p) =>
              p.courseId === courseId &&
              p.userId === currentUser!.id &&
              p.status === 'completed' &&
              p.lessonId !== null,
          )
          .map((p) => p.lessonId as string),
      );

      const dueAt = assignments.find((a) => a.courseId === courseId)?.dueAt ?? null;

      return { course, lessons, completedLessonIds, dueAt, lock };
    },
    [courseId, currentUser, t],
    { unauthenticated: t('courseDetail.sessionExpired'), error: t('courseDetail.loadError') },
  );

  const loginAction = <a href="/login">{t('login.navLink')}</a>;
  const coursesAction = <a href="/learn/courses">{t('courses.navLink')}</a>;

  if (loadState.status === 'loading') {
    return <PageState message={t('courseDetail.loading')} variant="loading" />;
  }

  if (loadState.status === 'unauthenticated') {
    return (
      <PageState
        title={t('courseDetail.title')}
        message={loadState.message}
        variant="error"
        action={loginAction}
      />
    );
  }

  if (loadState.status === 'error' || loadState.status === 'notFound') {
    return (
      <PageState
        title={t('courseDetail.title')}
        message={loadState.message}
        variant="error"
        action={coursesAction}
      />
    );
  }

  const { course, lessons, completedLessonIds, dueAt, lock } = loadState.data;
  const closed = lock != null && !lock.open;

  return (
    <div>
      <AdminPageHeader
        action={<a className="ds-button ds-button--secondary ds-button--sm" href="/learn/courses">{t('courseDetail.toList')}</a>}
        eyebrow={t('portal.eyebrow')}
        subtitle={course.description ? <RichText value={course.description} /> : undefined}
        title={course.title}
      />

      {closed ? <CourseLockWindow courseTitle={course.title} missing={lock.missing} /> : null}

      <CourseOverview closed={closed} courseId={courseId} done={completedLessonIds} dueAt={dueAt} lessons={lessons} />

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <CourseFacts course={course} dueAt={dueAt} lessons={lessons.length} />
        <div style={{ flex: '2 1 280px', minWidth: 0 }}><CourseRatingCard courseId={courseId} /></div>
      </div>
    </div>
  );
}
