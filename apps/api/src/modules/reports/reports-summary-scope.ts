import type { Prisma } from '@prisma/client';

import { expectedAssignee } from '../../common/expected-assignee.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { ManagerTeamScope, TeamScopeActor } from '../manager-team-scope/public.js';
import type { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { analyticsFieldFilter, type AnalyticsFieldFilters } from '../user-fields/public.js';
import { departmentPopulation } from './department-population.js';

export type ReportsDepartmentFilter = { departmentId: string; includeDescendants: boolean };

export type SummaryWheres = {
  progress: Prisma.ProgressWhereInput;
  certificate: Prisma.CertificateWhereInput;
  overdue: Prisma.AssignmentWhereInput;
};

type Sources = { prisma: PrismaService; teamScope: ManagerTeamScope; orgAccessScope: OrganizationAccessScopeService };

/** Which progress, certificates and overdue assignments the summary counts. */
export async function summaryWheres(sources: Sources, actor: TeamScopeActor, filter?: ReportsDepartmentFilter): Promise<SummaryWheres> {
  const baseWhere = { organizationId: actor.organizationId, deletedAt: null } as const;
  const overdueBase = { ...baseWhere, status: 'assigned' as const, dueAt: { lt: new Date() } };

  if (!filter) {
    const owned = sources.teamScope.userOwnedResource(actor);
    return {
      progress: { ...baseWhere, ...owned },
      certificate: { ...baseWhere, ...sources.teamScope.userOwnedResource(actor) },
      overdue: { ...overdueBase, ...sources.teamScope.assignment(actor), AND: [expectedAssignee] },
    };
  }

  const population = await departmentPopulation(sources.prisma, actor.organizationId, filter);
  const scopedUserWhere = await sources.orgAccessScope.user(actor);
  const scopedAssignmentWhere = await sources.orgAccessScope.assignment(actor);
  const user = { AND: [population, scopedUserWhere] };
  return {
    progress: { ...baseWhere, user },
    certificate: { ...baseWhere, user },
    overdue: { ...overdueBase, AND: [{ user: population }, scopedAssignmentWhere, expectedAssignee] },
  };
}

/** The same three lists, limited to the people with the chosen values of the user fields. */
export async function narrowByFields(prisma: PrismaService, actor: TeamScopeActor, wheres: SummaryWheres,
  fieldFilters: AnalyticsFieldFilters): Promise<SummaryWheres> {
  const user = await analyticsFieldFilter(prisma, actor.organizationId, actor.roles, fieldFilters);
  return {
    progress: { AND: [wheres.progress, { user }] },
    certificate: { AND: [wheres.certificate, { user }] },
    overdue: { AND: [wheres.overdue, { user }] },
  };
}
