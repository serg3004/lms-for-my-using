import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';

/** Stage 28.3: to how many people each course is assigned and how many of them finished it (the numbers on the course card). */
@Injectable()
export class CourseAssignmentStatsService {
  constructor(private readonly prisma: PrismaService) {}

  async attach<T extends { id: string }>(organizationId: string, items: T[]) {
    if (items.length === 0) return items.map((course) => ({ ...course, stats: { assigned: 0, completionPercent: 0 } }));
    const rows = await this.prisma.assignment.groupBy({
      by: ['courseId', 'status'],
      where: { organizationId, courseId: { in: items.map((course) => course.id) }, deletedAt: null, status: { not: 'cancelled' } },
      _count: { _all: true },
    });
    const assigned = new Map<string, number>();
    const done = new Map<string, number>();
    for (const row of rows) {
      assigned.set(row.courseId, (assigned.get(row.courseId) ?? 0) + row._count._all);
      if (row.status === 'completed') done.set(row.courseId, (done.get(row.courseId) ?? 0) + row._count._all);
    }
    return items.map((course) => {
      const total = assigned.get(course.id) ?? 0;
      return { ...course, stats: { assigned: total, completionPercent: total ? Math.round(((done.get(course.id) ?? 0) / total) * 100) : 0 } };
    });
  }
}
