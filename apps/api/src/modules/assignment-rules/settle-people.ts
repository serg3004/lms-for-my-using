import type { PrismaService } from '../../database/prisma.service.js';
import { syncAllDynamicGroups } from '../groups/public.js';
import { applyRulesAfterChange } from './assignment-rules.engine.js';

/**
 * Stage 28.9: everything that follows when people appear or their place, role or position changes: the dynamic groups
 * are recomputed once, then each person gets the courses of their position and of the rules they fit. Never throws.
 */
export async function settlePeople(prisma: PrismaService, organizationId: string, userIds: string[], trigger: 'join' | 'move'): Promise<void> {
  if (userIds.length === 0) return;
  await syncAllDynamicGroups(prisma, organizationId);
  for (const userId of userIds) await applyRulesAfterChange(prisma, organizationId, userId, trigger);
}

/**
 * After a place changes: the position shown next to the person follows the catalog position of the main department, then
 * the dynamic groups are recomputed.
 */
export async function refreshPlaces(prisma: PrismaService, organizationId: string, userIds: string[], positionId: string | undefined): Promise<void> {
  if (positionId && userIds.length > 0) {
    const position = await prisma.position.findFirst({ where: { id: positionId, organizationId }, select: { title: true } });
    if (position) await prisma.user.updateMany({ where: { organizationId, id: { in: userIds } }, data: { position: position.title } });
  }
  await syncAllDynamicGroups(prisma, organizationId);
}
