import { carrierOf, DEFAULT_HOLDERS, RIGHT_KEYS, roleHolds, type RightKey, type RightOverride } from '@lms/shared/role-rights';

import type { PrismaService } from '../../database/prisma.service.js';
import { enforcedActionsForRoute } from './custom-role-access.js';
import { rightRoutes } from './right-routes.js';

/** Whether the catalog actions of a custom role already open the pages of a right (the tick is on without an override). */
export function catalogCovers(permissions: readonly { action: string }[], right: RightKey): boolean {
  const granted = new Set(permissions.map((item) => item.action));
  return (rightRoutes[right] ?? []).some((route) => {
    const [controller, handler] = route.split('.');
    return enforcedActionsForRoute(controller!, handler!).some((action) => granted.has(action));
  });
}

/** The matrix «Роли и права» of one organisation: only the ticks that differ from the default are stored. */
export async function loadRightOverrides(prisma: PrismaService, organizationId: string, right?: RightKey): Promise<RightOverride[]> {
  const rows = await prisma.roleRightOverride.findMany({
    where: { organizationId, ...(right ? { rightKey: right } : {}) },
    select: { roleKey: true, rightKey: true, granted: true },
  });
  return rows.map((row) => ({ role: row.roleKey, right: row.rightKey, granted: row.granted }));
}

/** The custom roles that count for a person: active, assigned, and only while the organisation has custom roles on. */
export async function activeCustomRoleIds(prisma: PrismaService, organizationId: string, userId: string): Promise<string[]> {
  const organization = await prisma.organization.findFirst({ where: { id: organizationId }, select: { customRolesEnabled: true } });
  if (!organization?.customRolesEnabled) return [];
  const rows = await prisma.userCustomRoleAssignment.findMany({
    where: { organizationId, userId, state: 'active', role: { organizationId, state: 'active' } },
    select: { roleId: true },
  });
  return rows.map((row) => row.roleId);
}

export type RightDecision = {
  /** The built-in roles of the person that still hold the right. */
  roles: string[];
  /** A role (built-in or custom) was given the right it lacked: the request takes this width. */
  carrier: 'manager' | 'instructor' | null;
  /** Custom roles the right was taken from: their grants do not count for this request. */
  mutedCustomRoleIds: string[];
};

/** What the matrix says about one right of a person who is not an administrator; `null`: nothing was changed. */
export async function resolveRight(prisma: PrismaService, organizationId: string, userId: string, roles: readonly string[], right: RightKey): Promise<RightDecision | null> {
  const overrides = await loadRightOverrides(prisma, organizationId, right);
  if (overrides.length === 0) return null;
  const custom = await activeCustomRoleIds(prisma, organizationId, userId);
  const holding = roles.filter((role) => roleHolds(role, right, overrides));
  const given = [...holding, ...custom.filter((id) => roleHolds(id, right, overrides))].some((role) => !(DEFAULT_HOLDERS[right] as readonly string[]).includes(role));
  return {
    roles: holding,
    carrier: given ? carrierOf(right) : null,
    mutedCustomRoleIds: custom.filter((id) => overrides.some((item) => item.role === id && !item.granted)),
  };
}

/** Every right a person holds now, by their built-in roles and by their custom roles. */
export async function effectiveRights(prisma: PrismaService, organizationId: string, userId: string, roles: readonly string[]): Promise<RightKey[]> {
  if (roles.includes('admin')) return [...RIGHT_KEYS];
  const [overrides, ids] = await Promise.all([loadRightOverrides(prisma, organizationId), activeCustomRoleIds(prisma, organizationId, userId)]);
  const custom = ids.length ? await prisma.customRole.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, permissions: { select: { action: true } } } }) : [];
  return RIGHT_KEYS.filter((right) => roles.some((role) => roleHolds(role, right, overrides))
    || custom.some((role) => overrides.find((item) => item.role === role.id && item.right === right)?.granted ?? catalogCovers(role.permissions, right)));
}

/** How a person's rights differ from those of their built-in roles: what the client adds to and hides from the screens. */
export async function rightChanges(prisma: PrismaService, organizationId: string, userId: string, roles: readonly string[]) {
  if (roles.includes('admin') || (await prisma.roleRightOverride.count({ where: { organizationId } })) === 0) return { granted: [], revoked: [] };
  const now = new Set(await effectiveRights(prisma, organizationId, userId, roles));
  const before = new Set(RIGHT_KEYS.filter((right) => roles.some((role) => (DEFAULT_HOLDERS[right] as readonly string[]).includes(role))));
  return {
    granted: RIGHT_KEYS.filter((right) => now.has(right) && !before.has(right)),
    revoked: RIGHT_KEYS.filter((right) => before.has(right) && !now.has(right)),
  };
}
