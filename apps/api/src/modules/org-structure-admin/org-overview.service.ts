import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { courseAnalyticsQuerySchema, CourseAnalyticsService } from '../reports/public.js';

const PEOPLE_LIMIT = 5000;
/** A person with several roles is named by the widest one. */
const ROLE_ORDER = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const;

type Learning = { assigned: number; completed: number; overdue: number };

/** Stage 28.8: everything the screen «Организационная структура» shows about departments and their people. */
@Injectable()
export class OrgOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: CourseAnalyticsService,
  ) {}

  async overview(actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const [departments, people, learning] = await Promise.all([this.departments(organizationId), this.people(organizationId), this.learning(actor)]);
    return { departments, people: people.map((person) => ({ ...person, learning: learning.get(person.id) ?? null })) };
  }

  private async departments(organizationId: string) {
    const now = new Date();
    const rows = await this.prisma.department.findMany({
      where: { organizationId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        id: true, parentId: true, name: true, code: true, description: true, departmentTypeId: true,
        address: true, timezone: true, language: true, status: true, seeBelow: true,
        managers: {
          where: { type: 'DIRECT', effectiveTo: null, effectiveFrom: { lte: now } },
          orderBy: [{ isPrimary: 'desc' }, { effectiveFrom: 'asc' }],
          take: 1,
          select: { userId: true },
        },
        teamMembers: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, userId: true, role: true } },
        _count: { select: { workplaces: true } },
      },
    });
    return rows.map(({ managers, _count, ...row }) => ({ ...row, headId: managers[0]?.userId ?? null, workplaces: _count.workplaces }));
  }

  private async people(organizationId: string) {
    const rows = await this.prisma.user.findMany({
      where: { organizationId, deletedAt: null, status: { not: 'archived' } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      take: PEOPLE_LIMIT,
      select: {
        id: true, firstName: true, lastName: true, status: true,
        memberships: { select: { role: true } },
        departmentMemberships: {
          where: { isPrimary: true, effectiveTo: null },
          take: 1,
          select: { departmentId: true, position: { select: { id: true, title: true } } },
        },
      },
    });
    return rows.map(({ departmentMemberships, memberships, ...row }) => {
      const current = departmentMemberships[0];
      const role = ROLE_ORDER.find((name) => memberships.some((membership) => membership.role === name)) ?? 'learner';
      return { ...row, role, departmentId: current?.departmentId ?? null, positionId: current?.position?.id ?? null, position: current?.position?.title ?? null };
    });
  }

  /** Per person: how many courses are assigned, finished and overdue — the same rows as «Аналитика» counts. */
  private async learning(actor: TeamScopeActor) {
    const data = await this.analytics.loadRows(actor, courseAnalyticsQuerySchema.parse({}));
    const byUser = new Map<string, Learning>();
    for (const row of data.rows) {
      const entry = byUser.get(row.userId) ?? { assigned: 0, completed: 0, overdue: 0 };
      entry.assigned += 1;
      if (row.status === 'completed') entry.completed += 1;
      if (row.overdue) entry.overdue += 1;
      byUser.set(row.userId, entry);
    }
    return byUser;
  }
}
