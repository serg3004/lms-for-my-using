import { Injectable } from '@nestjs/common';

import { orgReportQueryDuration } from '../../common/observability/metrics.js';
import { observeOrgDuration } from '../../common/observability/org-observability.js';
import { observeReport } from '../../common/observability/metrics.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { analyticsFieldPresentation, type AnalyticsFieldFilters } from '../user-fields/public.js';
import { readSummary } from './reports-summary-data.js';
import { narrowByFields, summaryWheres, type ReportsDepartmentFilter } from './reports-summary-scope.js';

export type { ReportsDepartmentFilter };

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly orgAccessScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma, teamScope),
  ) {}

  /**
   * Without a department filter, scope stays exactly what it was before PR 278 (Group-only,
   * via ManagerTeamScope) -- the plan explicitly requires filterless reports to be unchanged.
   * With a filter, the requested department population is INTERSECTed with the unified
   * OrganizationAccessScope (Group UNION DepartmentManager DIRECT), so a manager can pull a
   * department-scoped view of their own managed subtree, while a sibling/foreign department
   * request naturally resolves to an empty population instead of an error.
   */
  async getSummary(
    actor: TeamScopeActor & { locale?: string | null },
    filter?: ReportsDepartmentFilter,
    fields?: { fieldFilters?: AnalyticsFieldFilters; groupByField?: string },
  ) {
    const sources = { prisma: this.prisma, teamScope: this.teamScope, orgAccessScope: this.orgAccessScope };
    return observeOrgDuration(orgReportQueryDuration, { report: filter ? 'department_summary' : 'summary' }, async () => {
      const presentation = fields?.groupByField
        ? await analyticsFieldPresentation(this.prisma, actor.organizationId, actor, fields.groupByField)
        : undefined;
      let wheres = await summaryWheres(sources, actor, filter);
      if (fields?.fieldFilters) wheres = await narrowByFields(this.prisma, actor, wheres, fields.fieldFilters);
      return readSummary(this.prisma, wheres, presentation);
    });
  }

  async getAdminDashboard(actor: TeamScopeActor) {
    return observeReport('admin_dashboard', () => this.getAdminDashboardObserved(actor));
  }

  private async getAdminDashboardObserved(actor: TeamScopeActor) {
    const where = { organizationId: actor.organizationId, deletedAt: null } as const;
    const [
      usersTotal,
      coursesTotal,
      progressTotal,
      progressCompletedTotal,
      certificatesTotal,
      pendingActivationCount,
      users,
      certificates,
      completedProgress,
    ] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.course.count({ where }),
      this.prisma.progress.count({ where }),
      this.prisma.progress.count({ where: { ...where, completedAt: { not: null } } }),
      this.prisma.certificate.count({ where }),
      this.prisma.user.count({ where: { ...where, status: 'invited' } }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 5,
        select: { id: true, firstName: true, lastName: true, createdAt: true },
      }),
      this.prisma.certificate.findMany({
        where,
        orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
        take: 5,
        select: { id: true, issuedAt: true },
      }),
      this.prisma.progress.findMany({
        where: { ...where, completedAt: { not: null } },
        orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
        take: 5,
        select: { id: true, completedAt: true },
      }),
    ]);

    const activity = [
      ...users.map((user) => ({ type: 'user_added' as const, id: user.id, date: user.createdAt, firstName: user.firstName, lastName: user.lastName })),
      ...certificates.map((certificate) => ({ type: 'certificate_issued' as const, id: certificate.id, date: certificate.issuedAt })),
      ...completedProgress.map((progress) => ({ type: 'lesson_completed' as const, id: progress.id, date: progress.completedAt! })),
    ].sort((left, right) => right.date.getTime() - left.date.getTime()).slice(0, 5);

    return {
      usersTotal,
      coursesTotal,
      completionRate: progressTotal === 0 ? 0 : Math.round((progressCompletedTotal / progressTotal) * 100),
      certificatesTotal,
      pendingActivationCount,
      activity,
    };
  }
}
