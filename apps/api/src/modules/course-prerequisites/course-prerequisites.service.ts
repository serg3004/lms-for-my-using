import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';

export type RequiredCourse = { id: string; title: string };
export type CourseLockState = { open: boolean; strictOrder: boolean; missing: RequiredCourse[] };

/**
 * Stage 27.6: courses that must be passed before another course opens, and the strict order of lessons.
 * A required course counts as passed when its certificate is valid, or, with no certificate yet, when every
 * published lesson is completed. An expired or revoked certificate means "not passed".
 */
@Injectable()
export class CoursePrerequisitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async list(courseId: string, organizationId: string): Promise<RequiredCourse[]> {
    await this.ensureCourse(courseId, organizationId);
    const rows = await this.prisma.coursePrerequisite.findMany({
      where: { courseId, organizationId, requiredCourse: { deletedAt: null } },
      select: { requiredCourse: { select: { id: true, title: true } } },
    });
    return rows.map((row) => row.requiredCourse).sort((a, b) => a.title.localeCompare(b.title));
  }

  async replace(courseId: string, organizationId: string, requiredIds: string[], actorId: string | null): Promise<RequiredCourse[]> {
    await this.ensureCourse(courseId, organizationId);
    const ids = [...new Set(requiredIds)];
    if (ids.includes(courseId)) throw new BadRequestException('A course cannot require itself');
    if (ids.length > 0) {
      const found = await this.prisma.course.count({ where: { id: { in: ids }, organizationId, deletedAt: null } });
      if (found !== ids.length) throw new NotFoundException('Required course not found');
      if (await this.reaches(ids, courseId, organizationId)) throw new ConflictException('The prerequisites would form a loop');
    }
    await this.prisma.$transaction([
      this.prisma.coursePrerequisite.deleteMany({ where: { courseId, organizationId } }),
      this.prisma.coursePrerequisite.createMany({ data: ids.map((requiredCourseId) => ({ organizationId, courseId, requiredCourseId })) }),
    ]);
    await this.auditLog.record({
      organizationId, actorId, action: 'course.updated', targetType: 'course', targetId: courseId,
      summary: 'Updated course prerequisites', metadata: { prerequisites: ids },
    });
    return this.list(courseId, organizationId);
  }

  async lockState(courseId: string, userId: string, organizationId: string): Promise<CourseLockState> {
    const course = await this.ensureCourse(courseId, organizationId);
    const required = await this.list(courseId, organizationId);
    const missing: RequiredCourse[] = [];
    for (const item of required) if (!(await this.isPassed(item.id, userId, organizationId))) missing.push(item);
    return { open: missing.length === 0, strictOrder: course.strictOrder, missing };
  }

  /** Throws `course_locked` for a learner whose required courses are not all passed. */
  async assertOpen(courseId: string, userId: string, organizationId: string) {
    const state = await this.lockState(courseId, userId, organizationId);
    if (!state.open) throw new ForbiddenException({ message: 'Course is closed until its prerequisites are passed', code: 'course_locked', missing: state.missing });
  }

  /** With the strict order switched on, a lesson opens only after every earlier published lesson is completed. */
  async assertLessonInOrder(courseId: string, lessonId: string, userId: string, organizationId: string) {
    const course = await this.ensureCourse(courseId, organizationId);
    if (!course.strictOrder) return;
    const lesson = await this.prisma.lesson.findFirst({ where: { id: lessonId, courseId, organizationId, deletedAt: null }, select: { order: true } });
    if (!lesson) return;
    const earlier = await this.prisma.lesson.findMany({ where: { courseId, organizationId, deletedAt: null, status: 'published', order: { lt: lesson.order } }, select: { id: true } });
    if (earlier.length === 0) return;
    const done = await this.prisma.progress.count({ where: { courseId, userId, organizationId, deletedAt: null, status: 'completed', lessonId: { in: earlier.map((row) => row.id) } } });
    if (done < earlier.length) throw new ForbiddenException({ message: 'Complete the earlier lessons first', code: 'lesson_locked' });
  }

  async isPassed(courseId: string, userId: string, organizationId: string): Promise<boolean> {
    const certificate = await this.prisma.certificate.findFirst({
      where: { courseId, userId, organizationId, deletedAt: null }, select: { status: true, validUntil: true },
    });
    if (certificate) return certificate.status === 'issued' && (!certificate.validUntil || certificate.validUntil > new Date());
    const [total, done] = await Promise.all([
      this.prisma.lesson.count({ where: { courseId, organizationId, deletedAt: null, status: 'published' } }),
      this.prisma.progress.count({ where: { courseId, userId, organizationId, deletedAt: null, status: 'completed', lessonId: { not: null }, lesson: { status: 'published', deletedAt: null } } }),
    ]);
    return total > 0 && done >= total;
  }

  private async reaches(startIds: string[], target: string, organizationId: string) {
    const seen = new Set<string>();
    let frontier = startIds;
    while (frontier.length > 0) {
      if (frontier.includes(target)) return true;
      for (const id of frontier) seen.add(id);
      const rows = await this.prisma.coursePrerequisite.findMany({ where: { organizationId, courseId: { in: frontier } }, select: { requiredCourseId: true } });
      frontier = [...new Set(rows.map((row) => row.requiredCourseId))].filter((id) => !seen.has(id));
    }
    return false;
  }

  private async ensureCourse(courseId: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({ where: { id: courseId, organizationId, deletedAt: null }, select: { id: true, strictOrder: true } });
    if (!course) throw new NotFoundException('Course not found');
    return course;
  }
}
