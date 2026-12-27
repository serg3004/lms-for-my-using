import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { applyPositionCourses } from '../assignment-rules/public.js';

/** Stage 28.8: the screen «Должности»: each position with its courses and people, and «Применить к сотрудникам». */
@Injectable()
export class OrgPositionsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(organizationId: string) {
    const rows = await this.prisma.position.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'asc' }, { code: 'asc' }, { id: 'asc' }],
      select: {
        id: true, code: true, title: true, description: true, status: true,
        positionCourses: {
          where: { status: 'active', course: { deletedAt: null } },
          orderBy: [{ createdAt: 'asc' }, { courseId: 'asc' }],
          select: { id: true, courseId: true, requirement: true, dueDays: true, course: { select: { title: true } } },
        },
        _count: { select: { memberships: { where: { effectiveTo: null, user: { deletedAt: null, status: { not: 'archived' } } } } } },
      },
    });
    return rows.map(({ positionCourses, _count, ...row }) => ({
      ...row,
      people: _count.memberships,
      courses: positionCourses.map(({ course, ...link }) => ({ ...link, title: course.title })),
    }));
  }

  /** The chosen courses become the position's list; a course already there keeps its term and «обязательный». */
  async setCourses(organizationId: string, positionId: string, courseIds: string[]) {
    await this.position(organizationId, positionId);
    const chosen = [...new Set(courseIds)];
    const courses = await this.prisma.course.count({ where: { id: { in: chosen }, organizationId, deletedAt: null } });
    if (courses !== chosen.length) throw new NotFoundException('Course not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.positionCourse.updateMany({
        where: { organizationId, positionId, status: 'active', courseId: { notIn: chosen } },
        data: { status: 'archived', archivedAt: new Date() },
      });
      for (const courseId of chosen) {
        await tx.positionCourse.upsert({
          where: { organizationId_positionId_courseId: { organizationId, positionId, courseId } },
          create: { organizationId, positionId, courseId },
          update: { status: 'active', archivedAt: null },
        });
      }
    });
    return { courseIds: chosen };
  }

  async apply(organizationId: string, positionId: string) {
    await this.position(organizationId, positionId);
    const people = await this.prisma.departmentMembership.findMany({
      where: { organizationId, positionId, effectiveTo: null, user: { deletedAt: null, status: 'active' } },
      select: { userId: true },
      distinct: ['userId'],
    });
    let assigned = 0;
    for (const { userId } of people) assigned += await applyPositionCourses(this.prisma, organizationId, userId);
    return { assigned };
  }

  private async position(organizationId: string, id: string) {
    const position = await this.prisma.position.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!position) throw new NotFoundException('Position not found');
  }
}
