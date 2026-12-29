import { CoursePrerequisitesService } from '../course-prerequisites/public.js';
import { publicLongreadProgress } from '@lms/shared/longread-progress';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { certificateSubjects, certificateTitle } from '../../common/longread-certificate.js';
import { PrismaService } from '../../database/prisma.service.js';
import { isLearnerOnly } from '../auth/public.js';
import { LearningTargetResolverService } from '../learning-targets/public.js';
import { ManagerTeamScope, normalizeActor, unrestrictedActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { CreateProgressInput } from './progress.schemas.js';

const progressSelect = {
  longreadReadingState: true,
  id: true,
  organizationId: true,
  courseId: true,
  lessonId: true,
  userId: true,
  status: true,
  score: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      firstName: true,
      lastName: true,
      email: true,
    },
  },
} as const;

@Injectable()
export class ProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly learningTargets: LearningTargetResolverService = new LearningTargetResolverService(prisma),
    private readonly prerequisites: CoursePrerequisitesService = new CoursePrerequisitesService(prisma),
  ) {}

  async listProgress(actorInput: TeamScopeActor | string, userId: string | undefined, page: number, pageSize: number, instructorId?: string) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const skip = (page - 1) * pageSize;
    const where = {
      organizationId,
      ...(userId !== undefined ? { userId } : {}),
      ...(instructorId ? { course: { instructors: { some: { instructorId, organizationId, deletedAt: null } } } } : {}),
      ...this.teamScope.userOwnedResource(actor),
      deletedAt: null,
    } as const;
    const [items, total] = await Promise.all([
      this.prisma.progress.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: pageSize, select: progressSelect }),
      this.prisma.progress.count({ where }),
    ]);
    return { items: items.map(publicLongreadProgress), page, pageSize, total };
  }

  async getProgress(progressId: string, actorInput: TeamScopeActor | string, userId?: string) {
    const actor = normalizeActor(actorInput);
    const progress = await this.prisma.progress.findFirst({
      where: {
        id: progressId,
        organizationId: actor.organizationId,
        ...this.teamScope.userOwnedResource(actor),
        ...(userId !== undefined ? { userId } : {}),
        deletedAt: null,
      },
      select: progressSelect,
    });

    if (!progress) {
      throw new NotFoundException('Progress not found');
    }

    return publicLongreadProgress(progress);
  }

  async createProgress(input: CreateProgressInput, actor: TeamScopeActor = unrestrictedActor(input.organizationId)) {
    const course = await this.ensureCourseExists(input.courseId, input.organizationId);
    await this.ensureUserExists(input.userId, input.organizationId, actor);

    if (isLearnerOnly(actor.roles)) {
      await this.ensureLearnerCanRecordProgress(input.courseId, input.userId, input.organizationId, course.selfEnrollmentEnabled);
      // Stage 27.6: a course closed by its prerequisites, or a lesson closed by the strict order, takes no progress.
      await this.prerequisites.assertOpen(input.courseId, input.userId, input.organizationId);
      if (input.lessonId) await this.prerequisites.assertLessonInOrder(input.courseId, input.lessonId, input.userId, input.organizationId);
    }

    if (input.lessonId) {
      const lesson = await this.ensureLessonBelongsToCourse(input.lessonId, input.courseId, input.organizationId);
      if (lesson.type === 'longread') throw new BadRequestException('Longread progress is calculated by the longread completion endpoint');
    }

    const update = { status: input.status, score: input.score ?? null, completedAt: input.completedAt ?? null };

    if (input.lessonId) {
      // Upsert on the (courseId, lessonId, userId) unique constraint: a repeat call for the same
      // target (e.g. in_progress -> completed) updates the existing row instead of silently
      // returning the stale one, and the unique index rules out duplicate rows under concurrent calls.
      return publicLongreadProgress(await this.prisma.progress.upsert({
        where: { courseId_lessonId_userId: { courseId: input.courseId, lessonId: input.lessonId, userId: input.userId } },
        create: input,
        update,
        select: progressSelect,
      }));
    }

    // Prisma cannot model an upsert target backed by a partial unique index. Keep the
    // insert/update decision in one PostgreSQL statement so concurrent first writes are
    // serialized by progress_course_level_active_key rather than racing in application code.
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "progress" (
        "id", "organization_id", "course_id", "lesson_id", "user_id",
        "status", "score", "completed_at", "created_at", "updated_at"
      ) VALUES (
        gen_random_uuid(), ${input.organizationId}::uuid, ${input.courseId}::uuid, NULL,
        ${input.userId}::uuid, ${input.status}::"ProgressStatus", ${input.score ?? null},
        ${input.completedAt ?? null}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      )
      ON CONFLICT ("organization_id", "course_id", "user_id")
        WHERE "lesson_id" IS NULL AND "deleted_at" IS NULL
      DO UPDATE SET
        "status" = EXCLUDED."status",
        "score" = EXCLUDED."score",
        "completed_at" = EXCLUDED."completed_at",
        "updated_at" = CURRENT_TIMESTAMP
      RETURNING "id"
    `;

    const row = rows[0];
    if (!row) {
      throw new Error('Course-level progress upsert returned no row');
    }

    return publicLongreadProgress(await this.prisma.progress.findUniqueOrThrow({ where: { id: row.id }, select: progressSelect }));
  }

  private async ensureCourseExists(courseId: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, selfEnrollmentEnabled: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }

  // A learner may only record progress on a course they have a current LearningTargetResolver
  // entitlement for (direct assignment, group, department, or position -- or the course allows
  // self-enrollment). Without this, any learner could fabricate progress on any course in their
  // org just by knowing its id, including courses never assigned to them (see docs/CONCERNS.md).
  // Any entitlement counts, regardless of REQUIRED/OPTIONAL -- a self-enrolled (OPTIONAL) course
  // must remain as accessible as it is today.
  private async ensureLearnerCanRecordProgress(
    courseId: string,
    userId: string,
    organizationId: string,
    selfEnrollmentEnabled: boolean,
  ) {
    const resolution = await this.learningTargets.resolveForUser(organizationId, userId, courseId, {
      course: { selfEnrollmentEnabled },
    });

    if (!resolution.isEntitled) {
      throw new ForbiddenException('Course is not assigned to this user and does not allow self-enrollment');
    }
  }

  private async ensureUserExists(userId: string, organizationId: string, actor: TeamScopeActor) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        ...this.teamScope.user(actor),
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  private async ensureLessonBelongsToCourse(lessonId: string, courseId: string, organizationId: string) {
    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        courseId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, type: true },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }
    return lesson;
  }

  async getProgressSummary(actorInput: TeamScopeActor | string, period: number) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const userId = actor.id;

    const now = new Date();
    const periodStart = new Date(now.getTime() - period * MS_PER_DAY);
    const weekStart = startOfWeekUtc(now);

    const [progressRows, attemptRows, certificateRows] = await Promise.all([
      this.prisma.progress.findMany({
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
      this.prisma.assessmentAttempt.findMany({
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
      this.prisma.certificate.findMany({
        where: { organizationId, userId, deletedAt: null, status: 'issued' },
        select: {
          id: true, issuedAt: true,
          ...certificateSubjects,
        },
      }),
    ]);

    const pendingCourses = new Set(attemptRows.filter((attempt) => attempt.status === 'pending_review').map((attempt) => attempt.courseId));
    const completedAttemptRows = attemptRows.filter((attempt) => attempt.status !== 'pending_review');
    const completedProgressRows = progressRows.filter((row) => row.status === 'completed' && row.completedAt);
    const startedCourseIds = [...new Set(progressRows.map((row) => row.courseId))];

    const totalLessonsByCourse = await this.prisma.lesson.groupBy({
      by: ['courseId'],
      where: { organizationId, courseId: { in: startedCourseIds }, status: 'published', deletedAt: null },
      _count: { _all: true },
    });
    const totalLessonsByCourseId = new Map(totalLessonsByCourse.map((row) => [row.courseId, row._count._all]));

    const completedLessonIdsByCourseId = new Map<string, Set<string>>();
    const latestActivityByCourseId = new Map<string, string>();
    for (const row of completedProgressRows) {
      const set = completedLessonIdsByCourseId.get(row.courseId) ?? new Set<string>();
      set.add(row.lessonId as string);
      completedLessonIdsByCourseId.set(row.courseId, set);

      const current = latestActivityByCourseId.get(row.courseId);
      const completedAtIso = row.completedAt!.toISOString();
      if (!current || completedAtIso > current) {
        latestActivityByCourseId.set(row.courseId, completedAtIso);
      }
    }

    const latestScoreByCourseId = new Map<string, number>();
    for (const attempt of completedAttemptRows) {
      const courseId = attempt.courseId;
      if (courseId && !latestScoreByCourseId.has(courseId)) {
        latestScoreByCourseId.set(courseId, attempt.percentage);
      }
    }

    const courseTitleById = new Map(progressRows.map((row) => [row.courseId, row.course.title]));

    const courses = startedCourseIds
      .map((courseId) => {
        const totalLessons = totalLessonsByCourseId.get(courseId) ?? 0;
        const completedLessons = completedLessonIdsByCourseId.get(courseId)?.size ?? 0;
        const percentage = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

        return {
          courseId,
          title: courseTitleById.get(courseId) ?? '',
          completedLessons,
          totalLessons,
          percentage,
          status: !pendingCourses.has(courseId) && totalLessons > 0 && completedLessons >= totalLessons ? ('completed' as const) : ('in_progress' as const),
          latestAssessmentScore: latestScoreByCourseId.get(courseId) ?? null,
        };
      })
      .sort((a, b) => (latestActivityByCourseId.get(b.courseId) ?? '').localeCompare(latestActivityByCourseId.get(a.courseId) ?? ''));

    const totalLessonsSum = [...totalLessonsByCourseId.values()].reduce((sum, count) => sum + count, 0);
    const totalCompletedSum = [...completedLessonIdsByCourseId.values()].reduce((sum, set) => sum + set.size, 0);
    const overallProgressPercent = totalLessonsSum > 0 ? Math.round((totalCompletedSum / totalLessonsSum) * 100) : 0;

    const lessonsInPeriod = completedProgressRows.filter((row) => row.completedAt! >= periodStart);
    const attemptsInPeriod = completedAttemptRows.filter((attempt) => attempt.completedAt! >= periodStart);
    const certificatesInPeriod = certificateRows.filter((certificate) => certificate.issuedAt >= periodStart);

    const lessonsCompletedCount = lessonsInPeriod.length;
    const avgAssessmentScore =
      attemptsInPeriod.length > 0
        ? Math.round(attemptsInPeriod.reduce((sum, attempt) => sum + attempt.percentage, 0) / attemptsInPeriod.length)
        : null;

    const activeDays = new Set<string>();
    for (const row of lessonsInPeriod) {
      activeDays.add(dateKeyUtc(row.completedAt!));
    }
    for (const attempt of attemptsInPeriod) {
      activeDays.add(dateKeyUtc(attempt.completedAt!));
    }
    const activeDaysCount = activeDays.size;

    const lessonsThisWeek = completedProgressRows.filter((row) => row.completedAt! >= weekStart);
    const weeklyGoal = { completed: lessonsThisWeek.length, target: WEEKLY_GOAL_TARGET };

    const activeDaysThisWeek = new Set<string>();
    for (const row of completedProgressRows) {
      if (row.completedAt! >= weekStart) activeDaysThisWeek.add(dateKeyUtc(row.completedAt!));
    }
    for (const attempt of completedAttemptRows) {
      if (attempt.completedAt! >= weekStart) activeDaysThisWeek.add(dateKeyUtc(attempt.completedAt!));
    }
    const streak = Array.from({ length: 7 }, (_, dayOfWeek) => {
      const date = new Date(weekStart.getTime() + dayOfWeek * MS_PER_DAY);
      return {
        dayOfWeek,
        date: dateKeyUtc(date),
        active: activeDaysThisWeek.has(dateKeyUtc(date)),
      };
    });

    const recentActivity = [
      ...lessonsInPeriod.map((row) => ({
        type: 'lesson_completed' as const,
        courseId: row.courseId,
        courseTitle: courseTitleById.get(row.courseId) ?? '',
        date: row.completedAt!.toISOString(),
      })),
      ...attemptsInPeriod.map((attempt) => ({
        type: 'assessment_passed' as const,
        courseId: attempt.courseId,
        courseTitle: (attempt.courseId && courseTitleById.get(attempt.courseId)) || '',
        score: attempt.percentage,
        date: attempt.completedAt!.toISOString(),
      })),
      ...certificatesInPeriod.map((certificate) => ({
        type: 'certificate_issued' as const,
        courseId: certificate.course?.id ?? null,
        courseTitle: certificateTitle(certificate),
        date: certificate.issuedAt.toISOString(),
      })),
    ]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 5);

    return {
      period,
      overallProgressPercent,
      lessonsCompletedCount,
      activeDaysCount,
      avgAssessmentScore,
      courses,
      weeklyGoal,
      streak,
      recentActivity,
    };
  }
}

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
