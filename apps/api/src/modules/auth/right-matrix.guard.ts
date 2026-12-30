import type { ExecutionContext } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedRequest } from './auth.guard.js';
import type { CurrentUser } from './auth.schemas.js';
import { loadEffectivePermissions, type EffectivePermissionsLookup } from './effective-permissions.loader.js';
import { resolveRight } from './role-right-overrides.js';
import { rightsOfRequest } from './right-routes.js';
import type { UserRole } from './roles.js';

/**
 * Stage 28.9: the matrix «Роли и права» takes rights from roles and gives them; the administrator always keeps all.
 * `allowedByRole` is what the policy of the route says alone; the answer is what it says after the matrix.
 */
export async function applyRightMatrix(
  prisma: PrismaService,
  context: ExecutionContext,
  request: AuthenticatedRequest,
  membershipRoles: readonly UserRole[],
  { allowed, allowedByRole }: { allowed: ReadonlySet<UserRole>; allowedByRole: boolean },
) {
  const currentUser = request.currentUser!;
  const route = `${context.getClass().name}.${context.getHandler().name}`;
  // Plan 28.12: a portal request is a plain learner's; a right given to the person must not widen what it shows.
  const rights = membershipRoles.includes('admin') || currentUser.portal ? [] : rightsOfRequest(route, request.body);
  let answer = { hasAllowedRole: allowedByRole, currentUser, mutedRoleIds: [] as string[] };
  for (const right of rights) {
    const decision = await resolveRight(prisma, currentUser.organizationId, currentUser.id, membershipRoles, right);
    if (!decision) {
      if (allowedByRole) return { hasAllowedRole: true, currentUser, mutedRoleIds: [] as string[] };
      continue;
    }
    const { carrier } = decision;
    const hasAllowedRole = decision.roles.some((role) => allowed.has(role as UserRole)) || (carrier !== null && allowed.has(carrier));
    answer = { hasAllowedRole, currentUser, mutedRoleIds: decision.mutedCustomRoleIds };
    if (!hasAllowedRole) continue;
    // The services size the answer by the roles of the request: the borrowed one narrows it to own courses or the team.
    if (carrier) {
      const roles = currentUser.roles.includes(carrier) ? currentUser.roles : [...currentUser.roles, carrier];
      request.currentUser = { ...currentUser, roles, givenRight: right };
    }
    return { ...answer, currentUser: request.currentUser! };
  }
  return answer;
}

/** The grants of the custom roles for this request, without those of a role the right was taken from. */
export function loadRequestPermissions(prisma: PrismaService, lookup: EffectivePermissionsLookup, user: CurrentUser, mutedRoleIds: readonly string[]) {
  return mutedRoleIds.length ? loadEffectivePermissions(prisma, user.organizationId, user.id, mutedRoleIds) : lookup.forUser(user);
}
