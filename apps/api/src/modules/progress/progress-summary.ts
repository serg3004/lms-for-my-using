import { certificateSubjects, certificateTitle } from '../../common/longread-certificate.js';
import type { PrismaService } from '../../database/prisma.service.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const WEEKLY_GOAL_TARGET = 3;

function startOfWeekUtc(date: Date): Date {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay();
  const daysSinceMonday = weekday === 0 ? 6 : weekday - 1;
  day.setUTCDate(day.getUTCDate() - daysSinceMonday);
  return day;
}

function dateKeyUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

type Learner = { organizationId: string; userId: string };

/** The learner's lesson progress, graded attempts and issued certificates. */
function summaryRows(prisma: PrismaService, { organizationId, userId }: Learner) {
  return Promise.all([
    prisma.progress.findMany({
      where: {
        organizationId,
        userId,
        deletedAt: null,
        lessonId: { not: null },
        lesson: { status: 'published', deletedAt: null },
      },
      select: {
        courseId: true,
        lessonId: true,
        status: true,
        completedAt: true,
        course: { select: { title: true } },
      },
    }),
    prisma.assessmentAttempt.findMany({
      where: {
        organizationId,
        countsTowardResults: true,
        // PR 540: a survey has no score, so it does not enter the learner's average.
        assessment: { mode: 'graded' },
        userId,
        deletedAt: null,
        completedAt: { not: null },
        status: { in: ['completed', 'pending_review'] },
      },
      select: {
        id: true,
        percentage: true,
        status: true,
        completedAt: true,
        courseId: true,
      },
      orderBy: { completedAt: 'desc' },
    }),
    prisma.certificate.findMany({
      where: { organizationId, userId, deletedAt: null, status: 'issued' },
      select: {
        id: true, issuedAt: true,
        ...certificateSubjects,
      },
    }),
  ]);
}

type Rows = Awaited<ReturnType<typeof summaryRows>>;
type Lessons = Rows[0];
type Attempts = Rows[1];
type Certificates = Rows[2];

/** Per course: the lessons completed and the moment of the last one. */
function completedByCourse(completed: Lessons) {
  const lessonIds = new Map<string, Set<string>>();
  const latestActivity = new Map<string, string>();
  for (const row of completed) {
    const set = lessonIds.get(row.courseId) ?? new Set<string>();
    set.add(row.lessonId as string);
    lessonIds.set(row.courseId, set);

    const current = latestActivity.get(row.courseId);
    const completedAtIso = row.completedAt!.toISOString();
    if (!current || completedAtIso > current) {
      latestActivity.set(row.courseId, completedAtIso);
    }
  }
  return { lessonIds, latestActivity };
}

/** The attempts come newest first, so the first one of a course is its latest score. */
function latestScores(attempts: Attempts) {
  const scores = new Map<string, number>();
  for (const { courseId, percentage } of attempts) {
    if (courseId && !scores.has(courseId)) scores.set(courseId, percentage);
  }
  return scores;
}

type CourseFigures = {
  titles: Map<string, string>; totals: Map<string, number>; lessonIds: Map<string, Set<string>>; latestActivity: Map<string, string>;
  pending: Set<string | null>; scores: Map<string, number>;
};

function courseViews(courseIds: string[], { titles, totals, lessonIds, latestActivity, pending, scores }: CourseFigures) {
  return courseIds
    .map((courseId) => {
      const totalLessons = totals.get(courseId) ?? 0;
      const completedLessons = lessonIds.get(courseId)?.size ?? 0;
      const percentage = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

      return {
        courseId,
        title: titles.get(courseId) ?? '',
        completedLessons,
        totalLessons,
        percentage,
        status: !pending.has(courseId) && totalLessons > 0 && completedLessons >= totalLessons ? ('completed' as const) : ('in_progress' as const),
        latestAssessmentScore: scores.get(courseId) ?? null,
      };
    })
    .sort((a, b) => (latestActivity.get(b.courseId) ?? '').localeCompare(latestActivity.get(a.courseId) ?? ''));
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The days of this week, Monday first, and whether anything was completed on each. */
function weekStreak(weekStart: Date, completions: Date[]) {
  const active = new Set(completions.filter((date) => date >= weekStart).map(dateKeyUtc));
  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const date = new Date(weekStart.getTime() + dayOfWeek * MS_PER_DAY);
    return {
      dayOfWeek,
      date: dateKeyUtc(date),
      active: active.has(dateKeyUtc(date)),
    };
  });
}

function recentActivity(lessons: Lessons, attempts: Attempts, certificates: Certificates, titles: Map<string, string>) {
  return [
    ...lessons.map((row) => ({
      type: 'lesson_completed' as const,
      courseId: row.courseId,
      courseTitle: titles.get(row.courseId) ?? '',
      date: row.completedAt!.toISOString(),
    })),
    ...attempts.map((attempt) => ({
      type: 'assessment_passed' as const,
      courseId: attempt.courseId,
      courseTitle: (attempt.courseId && titles.get(attempt.courseId)) || '',
      score: attempt.percentage,
      date: attempt.completedAt!.toISOString(),
    })),
    ...certificates.map((certificate) => ({
      type: 'certificate_issued' as const,
      courseId: certificate.course?.id ?? null,
      courseTitle: certificateTitle(certificate),
      date: certificate.issuedAt.toISOString(),
    })),
  ]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 5);
}

/** The counters of the chosen period, the weekly goal, the streak and the latest five events. */
function periodFigures(lessons: Lessons, attempts: Attempts, certificates: Certificates, { periodStart, weekStart }: { periodStart: Date; weekStart: Date }) {
  const lessonsInPeriod = lessons.filter((row) => row.completedAt! >= periodStart);
  const attemptsInPeriod = attempts.filter((attempt) => attempt.completedAt! >= periodStart);
  const activeDays = new Set([...lessonsInPeriod, ...attemptsInPeriod].map((row) => dateKeyUtc(row.completedAt!)));
  return {
    lessonsCompletedCount: lessonsInPeriod.length,
    activeDaysCount: activeDays.size,
    avgAssessmentScore: attemptsInPeriod.length > 0 ? Math.round(sum(attemptsInPeriod.map((attempt) => attempt.percentage)) / attemptsInPeriod.length) : null,
    weeklyGoal: { completed: lessons.filter((row) => row.completedAt! >= weekStart).length, target: WEEKLY_GOAL_TARGET },
    streak: weekStreak(weekStart, [...lessons, ...attempts].map((row) => row.completedAt!)),
    inPeriod: { lessons: lessonsInPeriod, attempts: attemptsInPeriod, certificates: certificates.filter((certificate) => certificate.issuedAt >= periodStart) },
  };
}

export async function progressSummary(prisma: PrismaService, learner: Learner, period: number) {
  const { organizationId } = learner;
  const now = new Date();
  const periodStart = new Date(now.getTime() - period * MS_PER_DAY);
  const weekStart = startOfWeekUtc(now);

  const [progressRows, attemptRows, certificateRows] = await summaryRows(prisma, learner);

  const pending = new Set(attemptRows.filter((attempt) => attempt.status === 'pending_review').map((attempt) => attempt.courseId));
  const attempts = attemptRows.filter((attempt) => attempt.status !== 'pending_review');
  const completed = progressRows.filter((row) => row.status === 'completed' && row.completedAt);
  const startedCourseIds = [...new Set(progressRows.map((row) => row.courseId))];

  const totalLessonsByCourse = await prisma.lesson.groupBy({
    by: ['courseId'],
    where: { organizationId, courseId: { in: startedCourseIds }, status: 'published', deletedAt: null },
    _count: { _all: true },
  });
  const totals = new Map(totalLessonsByCourse.map((row) => [row.courseId, row._count._all]));
  const { lessonIds, latestActivity } = completedByCourse(completed);
  const titles = new Map(progressRows.map((row) => [row.courseId, row.course.title]));

  const courses = courseViews(startedCourseIds, { titles, totals, lessonIds, latestActivity, pending, scores: latestScores(attempts) });
  const totalLessonsSum = sum([...totals.values()]);
  const totalCompletedSum = sum([...lessonIds.values()].map((set) => set.size));
  const { inPeriod, ...figures } = periodFigures(completed, attempts, certificateRows, { periodStart, weekStart });

  return {
    period,
    overallProgressPercent: totalLessonsSum > 0 ? Math.round((totalCompletedSum / totalLessonsSum) * 100) : 0,
    ...figures,
    courses,
    recentActivity: recentActivity(inPeriod.lessons, inPeriod.attempts, inPeriod.certificates, titles),
  };
}
