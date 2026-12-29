import type { Prisma } from '@prisma/client';

import { openRemediations, REMEDIAL_DUE_DAYS } from '../../common/remediation.js';
import { createFailedItemTasks, failedItems } from './checklist-task-rules.js';

/** Plan 28.11 (1): the lessons of the criteria that did not pass; a criterion without its own takes the lesson of the sheet. */
async function openChecklistRemediations(client: Prisma.TransactionClient, organizationId: string, instanceId: string, now: Date) {
  const found = await failedItems(client, organizationId, instanceId);
  // A guest is not an employee: there is nobody to give a lesson to.
  if (!found || found.instance.guestName || found.failed.length === 0) return 0;
  const { instance, sheet, failed } = found;
  const source = {
    organizationId, userId: instance.userId, checklistId: instance.checklistId, sourceId: instanceId, recheck: sheet.remedialRecheck ?? true,
  };
  const lessons = failed.map((item) => item.remedialLongreadId ?? sheet.remedialLongreadId);
  return openRemediations(client, source, lessons, sheet.remedialDueDays ?? REMEDIAL_DUE_DAYS, now);
}

/** What follows a finished check: tasks for what has to be fixed, lessons for what was not known. Safe to call again. */
export async function afterCheck(client: Prisma.TransactionClient, organizationId: string, instanceId: string, actorId: string, now = new Date()) {
  await createFailedItemTasks(client, organizationId, instanceId, actorId, now);
  await openChecklistRemediations(client, organizationId, instanceId, now);
}
