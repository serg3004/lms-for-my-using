import { BadRequestException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';

/** Plan 28.11 (6): the settings of a sheet about tasks. Copies and snapshots saved earlier have none: tasks are off. */
export const TASK_SELECT = { taskOnFail: true, taskDueDays: true, taskAssigneeId: true, remedialLongreadId: true, remedialDueDays: true, remedialRecheck: true } as const;

type FailureSettings = {
  taskOnFail?: boolean; taskDueDays?: number; taskAssigneeId?: string | null;
  remedialLongreadId?: string | null; remedialDueDays?: number; remedialRecheck?: boolean;
};

export const taskSettings = (sheet: FailureSettings) => ({
  taskOnFail: sheet.taskOnFail ?? false, taskDueDays: sheet.taskDueDays ?? 3, taskAssigneeId: sheet.taskAssigneeId ?? null,
  remedialLongreadId: sheet.remedialLongreadId ?? null, remedialDueDays: sheet.remedialDueDays ?? 7, remedialRecheck: sheet.remedialRecheck ?? true,
});

export async function assertTaskAssignee(prisma: PrismaService, organizationId: string, userId: string | null | undefined) {
  if (!userId) return;
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId, deletedAt: null, status: 'active' }, select: { id: true } });
  if (!user) throw new BadRequestException('The person chosen for tasks is not an active employee of the organization');
}
