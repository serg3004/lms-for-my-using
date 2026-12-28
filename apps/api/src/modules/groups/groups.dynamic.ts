import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import type { PrismaService } from '../../database/prisma.service.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';

/** Stage 27.8: the rule a dynamic group follows. Every field narrows the choice; an empty rule means all active people. */
export const groupRuleSchema = z
  .object({
    departmentId: z.guid().optional(),
    positionId: z.guid().optional(),
    role: z.enum(['learner', 'instructor', 'mentor', 'manager', 'admin']).optional(),
    hiredWithinDays: z.number().int().min(1).max(3650).optional(),
  })
  .strict();

export type GroupRule = z.infer<typeof groupRuleSchema>;

function hiredSince(since: Date): Prisma.UserWhereInput {
  const hireDate = { field: { key: 'hire_date', type: 'date' as const } };
  return {
    OR: [
      { userFieldValues: { some: { ...hireDate, value: { gte: since.toISOString().slice(0, 10) } } } },
      { userFieldValues: { none: hireDate }, createdAt: { gte: since } },
    ],
  };
}

/** Ids of the active people of an organization who fit the rule. */
export async function matchGroupRule(prisma: PrismaService, organizationId: string, rule: GroupRule, now = new Date()): Promise<string[]> {
  const departmentIds = rule.departmentId ? await getSubtreeDepartmentIds(prisma, [rule.departmentId], organizationId) : null;
  const placed =
    departmentIds || rule.positionId
      ? {
          departmentMemberships: {
            some: {
              organizationId,
              isPrimary: true,
              effectiveTo: null,
              ...(departmentIds ? { departmentId: { in: departmentIds } } : {}),
              ...(rule.positionId ? { positionId: rule.positionId } : {}),
            },
          },
        }
      : {};
  const users = await prisma.user.findMany({
    where: {
      organizationId,
      deletedAt: null,
      status: 'active',
      ...(rule.role ? { memberships: { some: { organizationId, role: rule.role } } } : {}),
      // Stage 28.9: «Принят за N дней» counts from the hire date; only a person without one is counted from the day of the account.
      ...(rule.hiredWithinDays ? hiredSince(new Date(now.getTime() - rule.hiredWithinDays * 86_400_000)) : {}),
      ...placed,
    },
    select: { id: true },
  });
  return users.map((user) => user.id);
}

/** Makes the members of a dynamic group equal to the people the rule picks; returns how many joined and left. */
export async function syncDynamicGroup(prisma: PrismaService, organizationId: string, groupId: string, rule: GroupRule) {
  const wanted = new Set(await matchGroupRule(prisma, organizationId, rule));
  const current = await prisma.groupMember.findMany({ where: { groupId, organizationId }, select: { userId: true, deletedAt: true } });
  const active = new Set(current.filter((member) => member.deletedAt === null).map((member) => member.userId));
  const known = new Set(current.map((member) => member.userId));

  const join = [...wanted].filter((id) => !active.has(id));
  const leave = [...active].filter((id) => !wanted.has(id));

  await prisma.$transaction([
    prisma.groupMember.createMany({ data: join.filter((id) => !known.has(id)).map((userId) => ({ groupId, userId, organizationId })) }),
    prisma.groupMember.updateMany({ where: { groupId, organizationId, userId: { in: join.filter((id) => known.has(id)) } }, data: { deletedAt: null } }),
    prisma.groupMember.updateMany({ where: { groupId, organizationId, userId: { in: leave }, deletedAt: null }, data: { deletedAt: new Date() } }),
  ]);
  return { joined: join.length, left: leave.length, total: wanted.size };
}

/** Recomputes every dynamic group of the organisation; called after people move between departments. Never throws: a failed recompute must not undo the move. */
export async function syncAllDynamicGroups(prisma: PrismaService, organizationId: string): Promise<void> {
  try {
    const groups = await prisma.group.findMany({ where: { organizationId, isDynamic: true, deletedAt: null }, select: { id: true, rule: true } });
    for (const group of groups) {
      const rule = groupRuleSchema.safeParse(group.rule);
      if (rule.success) await syncDynamicGroup(prisma, organizationId, group.id, rule.data);
    }
  } catch {
    // The button «Пересчитать» still recomputes by hand.
  }
}
