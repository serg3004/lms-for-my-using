import type { Prisma } from '@prisma/client';

import type { CurrentUser } from '../auth/public.js';
import type { ManagerTeamScope } from '../manager-team-scope/public.js';

/**
 * Whose works a reviewer sees. An administrator and a mentor see the whole organization; a manager their team; an
 * instructor the courses they teach. Somebody with several of these roles sees the union. Nobody reviews their own work.
 */
export function reviewerScope(actor: CurrentUser, teamScope: ManagerTeamScope): Prisma.WorkSubmissionWhereInput {
  const { organizationId, id } = actor;
  const base: Prisma.WorkSubmissionWhereInput = { organizationId, userId: { not: id }, user: { deletedAt: null }, course: { deletedAt: null } };
  if (actor.roles.includes('admin') || actor.roles.includes('mentor')) return base;
  const reachable: Prisma.WorkSubmissionWhereInput[] = [];
  if (actor.roles.includes('manager')) reachable.push({ user: teamScope.user({ id, organizationId, roles: ['manager'] }) });
  if (actor.roles.includes('instructor')) reachable.push({ course: { instructors: { some: { instructorId: id, organizationId, deletedAt: null } } } });
  return { ...base, OR: reachable };
}
