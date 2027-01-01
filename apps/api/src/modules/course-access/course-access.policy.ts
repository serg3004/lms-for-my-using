import { Injectable, NotFoundException, Optional } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { ObjectAccessService } from '../object-access/public.js';
import { taughtCertificates } from '../../common/longread-certificate.js';

export type CourseScopedUser = Pick<CurrentUser, 'id' | 'organizationId' | 'roles'>;
export type CourseResource = 'lesson' | 'material' | 'assessment' | 'question' | 'option' | 'assignment' | 'progress' | 'attempt' | 'certificate';

/** Central policy for instructor ownership of course-bound resources. */
@Injectable()
export class CourseAccessPolicy {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly objectAccess?: ObjectAccessService) {}

  isInstructorScoped(user: CourseScopedUser): boolean {
    return isInstructorCourseScoped(user);
  }

  courseWhere(user: CourseScopedUser) {
    return {
      organizationId: user.organizationId,
      deletedAt: null,
      ...(this.isInstructorScoped(user)
        ? { instructors: { some: { instructorId: user.id, organizationId: user.organizationId, deletedAt: null } } }
        : {}),
    } as const;
  }

  /** Courses narrowed to chosen people that this person is not one of (none for an administrator). */
  async hiddenCourseIds(user: CourseScopedUser) {
    return this.hiddenObjectIds(user, 'course');
  }

  /** The same for any kind of object that can be narrowed, so a list can leave them out before it counts. */
  async hiddenObjectIds(user: CourseScopedUser, type: Parameters<ObjectAccessService['hiddenIds']>[1]) {
    const actor = { id: user.id, organizationId: user.organizationId, roles: user.roles };
    return [...((await this.objectAccess?.hiddenIds(actor, type)) ?? [])];
  }

  /** The lessons a member of the staff may see in the list of tasks: an instructor those of their own courses, nobody those of a course narrowed away from them. */
  async lessonListScope(user: CourseScopedUser) {
    const hidden = await this.hiddenCourseIds(user);
    const own = this.isInstructorScoped(user) ? [{ course: { instructors: { some: { instructorId: user.id, organizationId: user.organizationId, deletedAt: null } } } }] : [];
    const all = [...own, ...(hidden.length > 0 ? [{ courseId: { notIn: hidden } }] : [])];
    return all.length > 0 ? { AND: all } : {};
  }

  /** `need` is `edit` for routes that change the course; the object access of stage 27.15 («Только выбранным») is checked for everybody. */
  async assertCourseAccess(courseId: string, user: CourseScopedUser, need: 'open' | 'edit' = 'open'): Promise<void> {
    if (this.isInstructorScoped(user)) {
      const course = await this.prisma.course.findFirst({
        where: { id: courseId, ...this.courseWhere(user) },
        select: { id: true },
      });

      if (!course) throw new NotFoundException('Course not found');
    }
    await this.assertObjectAccess(courseId, user, need);
  }

  /** The course behind a lesson: a person who may not open the course may not read its lessons either. */
  async assertLessonObjectAccess(lessonId: string, user: CourseScopedUser, need: 'open' | 'edit' = 'open'): Promise<void> {
    if (!this.objectAccess) return;
    const lesson = await this.prisma.lesson.findFirst({ where: { id: lessonId, organizationId: user.organizationId }, select: { courseId: true } });
    if (lesson) await this.assertObjectAccess(lesson.courseId, user, need);
  }

  /** A test (or an attempt at it) that is narrowed to chosen people cannot be opened or taken by anybody else, learners included. */
  async assertAssessmentObjectAccess(resource: 'assessment' | 'attempt', id: string, user: CourseScopedUser): Promise<void> {
    if (!this.objectAccess) return;
    const actor = { id: user.id, organizationId: user.organizationId, roles: user.roles };
    const assessmentId = resource === 'assessment'
      ? id
      : (await this.prisma.assessmentAttempt.findFirst({ where: { id, organizationId: user.organizationId }, select: { assessmentId: true } }))?.assessmentId;
    if (assessmentId) await this.objectAccess.assertOpen(actor, 'assessment', assessmentId);
  }

  private async assertObjectAccess(courseId: string, user: CourseScopedUser, need: 'open' | 'edit'): Promise<void> {
    if (!this.objectAccess) return;
    const actor = { id: user.id, organizationId: user.organizationId, roles: user.roles };
    if (need === 'edit') await this.objectAccess.assertEdit(actor, 'course', courseId);
    else await this.objectAccess.assertOpen(actor, 'course', courseId);
  }

  /**
   * Single-query ownership check: filters the resource directly through its course relation
   * (nested `course`/`assessment.course`) instead of a separate follow-up query to `course`.
   */
  async assertResourceAccess(resource: CourseResource, resourceId: string, user: CourseScopedUser): Promise<void> {
    if (!this.isInstructorScoped(user)) return;

    const where = { id: resourceId, organizationId: user.organizationId, deletedAt: null };
    const course = this.courseWhere(user);
    let record: { id: string } | null;
    switch (resource) {
      case 'lesson': record = await this.prisma.lesson.findFirst({ where: { ...where, course }, select: { id: true } }); break;
      // PR 582: a library material is reachable through its connections as well as through its own course.
      case 'material': record = await this.prisma.courseMaterial.findFirst({ where: { ...where, OR: [{ course }, { links: { some: { course } } }] }, select: { id: true } }); break;
      case 'assessment': record = await this.prisma.assessment.findFirst({ where: { ...where, course }, select: { id: true } }); break;
      case 'assignment': record = await this.prisma.assignment.findFirst({ where: { ...where, course }, select: { id: true } }); break;
      case 'progress': record = await this.prisma.progress.findFirst({ where: { ...where, course }, select: { id: true } }); break;
      case 'attempt':
        record = await this.prisma.assessmentAttempt.findFirst({ where: { ...where, course }, select: { id: true } });
        break;
      case 'certificate': record = await this.prisma.certificate.findFirst({ where: { ...where, OR: taughtCertificates(user.id, course) }, select: { id: true } }); break;
      case 'question':
        record = await this.prisma.assessmentQuestion.findFirst({ where: { ...where, assessment: { course } }, select: { id: true } });
        break;
      case 'option':
        record = await this.prisma.assessmentAnswerOption.findFirst({
          where: { ...where, question: { assessment: { course } } },
          select: { id: true },
        });
        break;
    }
    if (!record) throw new NotFoundException('Course resource not found');
  }

  async assignInstructor(
    courseId: string,
    user: CourseScopedUser,
    client: Pick<PrismaService, 'courseInstructor'> = this.prisma,
  ): Promise<void> {
    if (!this.isInstructorScoped(user)) return;

    await client.courseInstructor.upsert({
      where: { courseId_instructorId: { courseId, instructorId: user.id } },
      create: { courseId, instructorId: user.id, organizationId: user.organizationId },
      update: { deletedAt: null },
    });
  }
}
export function isInstructorCourseScoped(user: CourseScopedUser): boolean {
  return user.roles.includes('instructor') && !user.roles.includes('admin');
}
