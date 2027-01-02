import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { releaseSlugOnDelete } from '../../common/soft-delete-slug.js';
import { assertLibraryFolder } from '../../common/library-folder-check.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import type { CourseScopedUser } from '../course-access/public.js';
import { AssignCourseInstructorInput, CreateCourseInput, UpdateCourseInput, UpdateCourseStatusInput } from './courses.schemas.js';
import { addCourseInstructor, fetchInstructors, removeCourseInstructor } from './course-instructors.js';
import { courseCompletion, withCourseMetrics } from './course-metrics.js';
import { listedCourses, type CourseVisibility } from './course-visibility.js';

export const courseSelect = {
  id: true,
  organizationId: true,
  title: true,
  slug: true,
  description: true,
  category: true,
  durationMinutes: true,
  status: true,
  selfEnrollmentEnabled: true,
  color: true,
  coverIcon: true, coverUpdatedAt: true,
  strictOrder: true,
  certValidMonths: true,
  folderId: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: { lessons: true },
  },
} as const;

@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseAccess: CourseAccessPolicy,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** `instructorId` narrows to that instructor's courses, `folderId` to a folder (null: outside folders). */
  async listCourses(organizationId: string, { page, pageSize }: { page: number; pageSize: number },
    { instructorId, visibility = {}, folderId }: { instructorId?: string; visibility?: CourseVisibility; folderId?: string | null } = {}) {
    const skip = (page - 1) * pageSize;
    const where = {
      organizationId,
      deletedAt: null,
      ...(instructorId ? { instructors: { some: { instructorId, organizationId, deletedAt: null } } } : {}),
      ...listedCourses(visibility, folderId),
    } as const;
    const [items, total] = await Promise.all([
      this.prisma.course.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: pageSize, select: courseSelect }),
      this.prisma.course.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }

  async listCourseSummaries(organizationId: string, page: number, pageSize: number, instructorId?: string, visibility: CourseVisibility = {}) {
    const result = await this.listCourses(organizationId, { page, pageSize }, { instructorId, visibility });
    return { ...result, items: await withCourseMetrics(this.prisma, organizationId, result.items) };
  }

  async getCourse(courseId: string, organizationId: string, hideDrafts = false) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
        ...(hideDrafts ? { status: { not: 'draft' as const } } : {}),
      },
      select: courseSelect,
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }

  async getCourseCompletion(courseId: string, userId: string, organizationId: string) {
    await this.ensureCourseExists(courseId, organizationId);

    return courseCompletion(this.prisma, courseId, userId, organizationId);
  }

  async createCourse(input: CreateCourseInput, user: CourseScopedUser) {
    const organization = await this.prisma.organization.findFirst({
      where: {
        id: input.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
    await assertLibraryFolder(this.prisma, input.organizationId, 'course', input.folderId);

    const existingCourse = await this.prisma.course.findUnique({
      where: {
        organizationId_slug: {
          organizationId: input.organizationId,
          slug: input.slug,
        },
      },
      select: { id: true },
    });

    if (existingCourse) {
      throw new ConflictException('Course slug already exists in organization');
    }

    // Course creation and instructor ownership assignment must succeed or fail together —
    // otherwise a failed assignInstructor leaves an orphaned course the creator can't see
    // (CourseAccessGuard filters instructors by CourseInstructor rows).
    const course = await this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: input,
        select: courseSelect,
      });

      await this.courseAccess.assignInstructor(course.id, user, tx);

      return course;
    });

    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId: user.id,
      action: 'course.created',
      targetType: 'course',
      targetId: course.id,
      summary: `Created course ${course.title}`,
    });

    return course;
  }

  async updateCourse(courseId: string, organizationId: string, input: UpdateCourseInput, actorId: string | null = null) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, slug: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    if (input.slug && input.slug !== course.slug) {
      const existingCourse = await this.prisma.course.findUnique({
        where: {
          organizationId_slug: {
            organizationId,
            slug: input.slug,
          },
        },
        select: { id: true },
      });

      if (existingCourse) {
        throw new ConflictException('Course slug already exists in organization');
      }
    }

    const updated = await this.prisma.course.update({
      where: { id: courseId, organizationId },
      data: input,
      select: courseSelect,
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'course.updated',
      targetType: 'course',
      targetId: courseId,
      summary: `Updated course ${updated.title}`,
      metadata: { fields: Object.keys(input) },
    });

    return updated;
  }

  async updateCourseStatus(courseId: string, organizationId: string, status: UpdateCourseStatusInput['status'], actorId: string | null = null) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const updated = await this.prisma.course.update({
      where: { id: courseId, organizationId },
      data: { status },
      select: courseSelect,
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'course.updated',
      targetType: 'course',
      targetId: courseId,
      summary: `Set course ${updated.title} status to ${status}`,
      metadata: { status },
    });

    return updated;
  }

  async deleteCourse(courseId: string, organizationId: string, actorId: string | null = null) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId, deletedAt: null },
      select: { id: true, slug: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    await this.prisma.course.update({
      where: { id: courseId, organizationId },
      data: { deletedAt: new Date(), slug: releaseSlugOnDelete(course.slug, course.id) },
      select: { id: true },
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'course.deleted',
      targetType: 'course',
      targetId: courseId,
      summary: `Deleted course ${course.slug}`,
    });
  }

  async listInstructors(courseId: string, organizationId: string) {
    await this.ensureCourseExists(courseId, organizationId);

    return fetchInstructors(this.prisma, courseId, organizationId);
  }

  async addInstructor(courseId: string, organizationId: string, input: AssignCourseInstructorInput) {
    await this.ensureCourseExists(courseId, organizationId);
    await addCourseInstructor(this.prisma, courseId, organizationId, input.instructorId);
    return fetchInstructors(this.prisma, courseId, organizationId);
  }

  async removeInstructor(courseId: string, organizationId: string, instructorId: string) {
    await removeCourseInstructor(this.prisma, courseId, organizationId, instructorId);
    return fetchInstructors(this.prisma, courseId, organizationId);
  }

  private async ensureCourseExists(courseId: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }
  }
}
