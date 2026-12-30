import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { courseSelect } from './courses.service.js';

type Person = { id: string; organizationId: string };

/** The departments above the person's own, so an assignment given «with everything below» reaches them. */
function ancestorsOf(own: readonly string[], departments: readonly { id: string; parentId: string | null }[]) {
  const parents = new Map(departments.map((department) => [department.id, department.parentId]));
  const found = new Set<string>();
  for (const id of own) {
    for (let parent = parents.get(id); parent && !found.has(parent); parent = parents.get(parent)) found.add(parent);
  }
  return [...found];
}

/**
 * Plan 28.12, «Мои курсы» of the portal: the courses that are the person's — assigned to them, their group or department,
 * or already started (a lesson, a test attempt or a certificate). Drafts never show.
 */
@Injectable()
export class MyCoursesService {
  constructor(private readonly prisma: PrismaService) {}

  private async assignedToMe({ id, organizationId }: Person) {
    const [memberships, departments] = await Promise.all([
      this.prisma.departmentMembership.findMany({ where: { organizationId, userId: id, effectiveTo: null }, select: { departmentId: true } }),
      this.prisma.department.findMany({ where: { organizationId }, select: { id: true, parentId: true } }),
    ]);
    const own = memberships.map((membership) => membership.departmentId);
    return {
      deletedAt: null,
      OR: [
        { userId: id },
        { group: { members: { some: { userId: id, deletedAt: null } } } },
        { departmentId: { in: own } },
        { departmentId: { in: ancestorsOf(own, departments) }, includeDescendants: true },
      ],
    };
  }

  async list(person: Person, page: number, pageSize: number) {
    const mine = { userId: person.id, deletedAt: null };
    const where = {
      organizationId: person.organizationId,
      deletedAt: null,
      status: { not: 'draft' as const },
      OR: [
        { assignments: { some: await this.assignedToMe(person) } },
        { progress: { some: mine } },
        { assessmentAttempts: { some: mine } },
        { certificates: { some: { userId: person.id } } },
      ],
    };
    const [items, total] = await Promise.all([
      this.prisma.course.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, select: courseSelect }),
      this.prisma.course.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }
}
