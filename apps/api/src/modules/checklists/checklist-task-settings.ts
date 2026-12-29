import { BadRequestException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';

/** Plan 28.11 (6): the settings of a sheet about tasks. Copies and snapshots saved earlier have none: tasks are off. */
export const TASK_SELECT = { taskOnFail: true, taskDueDays: true, taskAssigneeId: true } as const;

export const taskSettings = (sheet: { taskOnFail?: boolean; taskDueDays?: number; taskAssigneeId?: string | null }) =>
  ({ taskOnFail: sheet.taskOnFail ?? false, taskDueDays: sheet.taskDueDays ?? 3, taskAssigneeId: sheet.taskAssigneeId ?? null });

export async function assertTaskAssignee(prisma: PrismaService, organizationId: string, userId: string | null | undefined) {
  if (!userId) return;
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId, deletedAt: null, status: 'active' }, select: { id: true } });
  if (!user) throw new BadRequestException('The person chosen for tasks is not an active employee of the organization');
}
