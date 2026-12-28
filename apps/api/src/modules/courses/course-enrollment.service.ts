import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { LearningTargetResolverService } from '../learning-targets/public.js';

export type EnrollableCourse = { id: string; title: string; description: string | null; lessons: number };

type Person = { id: string; organizationId: string };

/** How many open courses one page offers; a catalog larger than this needs a search first. */
const CATALOG_LIMIT = 100;

/**
 * Stage 28.10: self-enrollment. A published course that allows it is offered to a person who has
 * neither an assignment to it (own, through a group, a division or a position) nor progress on it.
 * Enrolling makes an ordinary assignment with no due date, so the course shows up in every screen
 * and report the same way as an assigned one.
 */
@Injectable()
export class CourseEnrollmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly targets: LearningTargetResolverService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async catalog(person: Person): Promise<EnrollableCourse[]> {
    const courses = await this.prisma.course.findMany({
      where: {
        organizationId: person.organizationId, deletedAt: null, status: 'published', selfEnrollmentEnabled: true,
        progress: { none: { userId: person.id, deletedAt: null } },
        assignments: { none: { userId: person.id, deletedAt: null, status: { not: 'cancelled' } } },
      },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      take: CATALOG_LIMIT,
      select: { id: true, title: true, description: true, _count: { select: { lessons: { where: { deletedAt: null, status: 'published' } } } } },
    });
    const offered: EnrollableCourse[] = [];
    for (const course of courses) {
      if (await this.alreadyTargeted(person, course.id)) continue;
      offered.push({ id: course.id, title: course.title, description: course.description, lessons: course._count.lessons });
    }
    return offered;
  }

  async enroll(courseId: string, person: Person) {
    const created = await this.prisma.$transaction(async (tx) => {
      // Two taps at once must not make two assignments.
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId}::uuid AND organization_id = ${person.organizationId}::uuid FOR UPDATE`;
      const course = await tx.course.findFirst({
        where: { id: courseId, organizationId: person.organizationId, deletedAt: null, status: 'published', selfEnrollmentEnabled: true },
        select: { id: true },
      });
      if (!course) throw new NotFoundException('Course not found');
      const existing = await tx.assignment.findFirst({
        where: { organizationId: person.organizationId, courseId, userId: person.id, deletedAt: null, status: { not: 'cancelled' } },
        select: { id: true },
      });
      if (existing || (await this.alreadyTargeted(person, courseId))) return null;
      return tx.assignment.create({ data: { organizationId: person.organizationId, courseId, userId: person.id, source: 'self' }, select: { id: true } });
    });
    if (created) {
      await this.auditLog.record({
        organizationId: person.organizationId, actorId: person.id, action: 'assignment.created',
        targetType: 'assignment', targetId: created.id, summary: 'Enrolled into a course',
        metadata: { courseId, userId: person.id, source: 'self' },
      });
    }
    return { enrolled: true };
  }

  private async alreadyTargeted(person: Person, courseId: string) {
    const resolution = await this.targets.resolveForUser(person.organizationId, person.id, courseId, { course: { selfEnrollmentEnabled: false } });
    return resolution.isEntitled;
  }
}
