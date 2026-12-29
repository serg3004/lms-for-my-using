import { BadRequestException, ForbiddenException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import { MAX_BULK_CHECKLIST_RECIPIENTS, type BulkAssignChecklistInput } from './checklists.schemas.js';

/**
 * The people behind the targets of a bulk assignment, checked: active, of this organization, and for a manager only those of
 * the groups they manage. Used by the bulk assignment and by a repeating schedule (plan 28.11, 7).
 */
export async function resolveBulkRecipients(prisma: PrismaService, organizationId: string, targets: BulkAssignChecklistInput['targets'], actorId: string, actorRoles: string[]) {
  const userTargetIds = targets.filter((target) => target.type === 'user').map((target) => target.id);
  const groupTargetIds = targets.filter((target) => target.type === 'group').map((target) => target.id);
  const includeManagerTeam = targets.some((target) => target.type === 'manager_team');
  const managerScoped = actorRoles.includes('manager') && !actorRoles.some((role) => role === 'admin' || role === 'instructor');

  const managedGroups = await prisma.managerGroup.findMany({
    where: { organizationId, managerId: actorId, deletedAt: null },
    select: { groupId: true },
  });
  const managedGroupIds = managedGroups.map(({ groupId }) => groupId);
  if (managerScoped && groupTargetIds.some((id) => !managedGroupIds.includes(id))) {
    throw new ForbiddenException('You can only assign checklists to groups you manage');
  }

  const requestedGroupIds = [...new Set([...groupTargetIds, ...(includeManagerTeam ? managedGroupIds : [])])];
  const groups = requestedGroupIds.length === 0 ? [] : await prisma.group.findMany({
    where: { id: { in: requestedGroupIds }, organizationId, status: 'active', deletedAt: null },
    select: { id: true },
  });
  if (groups.length !== requestedGroupIds.length) {
    throw new BadRequestException('One or more target groups are invalid');
  }

  const membershipGroupIds = [...new Set([...requestedGroupIds, ...(managerScoped ? managedGroupIds : [])])];
  const memberships = membershipGroupIds.length === 0 ? [] : await prisma.groupMember.findMany({
    where: { organizationId, groupId: { in: membershipGroupIds }, deletedAt: null },
    select: { userId: true, groupId: true },
  });
  const recipientIds = new Set(userTargetIds);
  memberships.filter(({ groupId }) => requestedGroupIds.includes(groupId)).forEach(({ userId }) => recipientIds.add(userId));
  if (recipientIds.size === 0) throw new BadRequestException('Bulk assignment resolved to no recipients');
  if (recipientIds.size > MAX_BULK_CHECKLIST_RECIPIENTS) {
    throw new BadRequestException(`Bulk assignment is limited to ${MAX_BULK_CHECKLIST_RECIPIENTS} recipients`);
  }

  const orderedRecipientIds = [...recipientIds].sort();
  const users = orderedRecipientIds.length === 0 ? [] : await prisma.user.findMany({
    where: { id: { in: orderedRecipientIds }, organizationId, status: 'active', deletedAt: null },
    select: { id: true },
  });
  if (users.length !== orderedRecipientIds.length) {
    throw new BadRequestException('One or more target users are invalid');
  }
  if (managerScoped) {
    const managedMemberIds = new Set(memberships.filter(({ groupId }) => managedGroupIds.includes(groupId)).map(({ userId }) => userId));
    if (orderedRecipientIds.some((id) => !managedMemberIds.has(id))) {
      throw new ForbiddenException('You can only assign checklists to users in groups you manage');
    }
  }
  return orderedRecipientIds;
}
