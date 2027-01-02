import type { PrismaService } from '../../database/prisma.service.js';

const completedProgressStatus = 'completed' as const;

type ProgressRow = { courseId: string; userId: string; status: string; _count: { _all: number } };

/** Per course, per learner: how many published lessons they completed (0 for one who only started). */
function learnersOf(rows: ProgressRow[]) {
  const byCourse = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const learners = byCourse.get(row.courseId) ?? new Map<string, number>();
    if (!learners.has(row.userId)) learners.set(row.userId, 0);
    if (row.status === completedProgressStatus) learners.set(row.userId, (learners.get(row.userId) ?? 0) + row._count._all);
    byCourse.set(row.courseId, learners);
  }
  return byCourse;
}

function metricsOf(learners: Map<string, number>, totalLessons: number) {
  const completed = totalLessons > 0
    ? [...learners.values()].filter((completedLessons) => completedLessons >= totalLessons).length
    : 0;
  return { enrolled: learners.size, inProgress: learners.size - completed, completed };
}

/** Adds to every listed course how many people take it and how many finished it. */
export async function withCourseMetrics<T extends { id: string }>(prisma: PrismaService, organizationId: string, courses: T[]) {
  const courseIds = courses.map((course) => course.id);
  if (courseIds.length === 0) return courses;

  const [lessonCounts, learnerProgress] = await Promise.all([
    prisma.lesson.groupBy({
      by: ['courseId'],
      where: { organizationId, courseId: { in: courseIds }, deletedAt: null, status: 'published' },
      _count: { _all: true },
    }),
    prisma.progress.groupBy({
      by: ['courseId', 'userId', 'status'],
      where: {
        organizationId,
        courseId: { in: courseIds },
        deletedAt: null,
        lessonId: { not: null },
        lesson: { deletedAt: null, status: 'published' },
      },
      _count: { _all: true },
    }),
  ]);

  const lessonsByCourse = new Map(lessonCounts.map((row) => [row.courseId, row._count._all]));
  const learnersByCourse = learnersOf(learnerProgress);

  return courses.map((course) => ({
    ...course,
    metrics: metricsOf(learnersByCourse.get(course.id) ?? new Map<string, number>(), lessonsByCourse.get(course.id) ?? 0),
  }));
}

/** How many published lessons of the course the person has completed. */
export async function courseCompletion(prisma: PrismaService, courseId: string, userId: string, organizationId: string) {
  const [totalLessons, completedLessons] = await Promise.all([
    prisma.lesson.count({
      where: {
        courseId,
        organizationId,
        deletedAt: null,
        status: 'published',
      },
    }),
    prisma.progress.count({
      where: {
        courseId,
        userId,
        organizationId,
        deletedAt: null,
        status: completedProgressStatus,
        lessonId: { not: null },
        lesson: {
          status: 'published',
          deletedAt: null,
        },
      },
    }),
  ]);

  const isCompleted = totalLessons > 0 && completedLessons >= totalLessons;
  const percentage = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  return {
    courseId,
    userId,
    organizationId,
    totalLessons,
    completedLessons,
    isCompleted,
    percentage,
  };
}
