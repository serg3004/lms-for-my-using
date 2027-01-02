import { CoursePrerequisitesService } from '../course-prerequisites/public.js';
import { publicLongreadProgress } from '@lms/shared/longread-progress';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { isLearnerOnly } from '../auth/public.js';
import { LearningTargetResolverService } from '../learning-targets/public.js';
import { ManagerTeamScope, normalizeActor, unrestrictedActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { progressSummary } from './progress-summary.js';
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

  /** What the learner's «Мой прогресс» shows about themselves over the chosen number of days. */
  async getProgressSummary(actorInput: TeamScopeActor | string, period: number) {
    const actor = normalizeActor(actorInput);
    return progressSummary(this.prisma, { organizationId: actor.organizationId, userId: actor.id }, period);
  }
}
