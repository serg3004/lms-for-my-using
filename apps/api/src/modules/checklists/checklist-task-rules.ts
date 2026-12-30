import { plainText } from '@lms/shared/rich-text';
import type { Prisma } from '@prisma/client';

/** Plan 28.11 (6): which criteria of a finished check did not pass, and the tasks they become. */
export const CHECKLIST_TASKS_LINK = '/learn/checklists?tasks=1';
const DAY_MS = 24 * 60 * 60 * 1000;

type SheetItem = { id: string; text: string; answerKind?: string | null; remedialLongreadId?: string | null; scale?: { levels: Array<{ value: number; score: number }> } | null };
export type TaskSheet = {
  scoringMode?: string; scaleLevels?: Array<{ level: number; points?: number }> | null;
  taskOnFail?: boolean; taskDueDays?: number; taskAssigneeId?: string | null; items: SheetItem[];
  remedialLongreadId?: string | null; remedialDueDays?: number; remedialRecheck?: boolean;
};
export type TaskAnswer = { itemId: string; checked: boolean; scaleLevel: number | null; numberValue?: number | null; answerState: string; comment: string | null };

function levelsOf(sheet: TaskSheet, item: SheetItem) {
  if (item.scale) return item.scale.levels;
  return sheet.scoringMode === 'scale' ? (sheet.scaleLevels ?? []).map((level) => ({ value: level.level, score: level.points ?? 0 })) : null;
}

/** Answered and not passed: «no», a number outside its limits, or the lowest level of a scale. «N/A» and empty are not failures. */
export function isFailed(sheet: TaskSheet, item: SheetItem, answer: TaskAnswer | undefined) {
  if (!answer || answer.answerState !== 'answered') return false;
  if (item.answerKind === 'number') return typeof answer.numberValue === 'number' && !answer.checked;
  const levels = levelsOf(sheet, item);
  if (!levels) return !answer.checked;
  const scores = levels.map((level) => level.score);
  const lowest = Math.min(...scores);
  return lowest !== Math.max(...scores) && levels.find((level) => level.value === answer.scaleLevel)?.score === lowest;
}

/** The first of them who still works here. */
async function firstActive(client: Prisma.TransactionClient, organizationId: string, candidates: Array<string | null | undefined>) {
  const ids = candidates.filter((id): id is string => Boolean(id));
  const active = await client.user.findMany({ where: { organizationId, id: { in: ids }, deletedAt: null, status: 'active' }, select: { id: true } });
  return ids.find((id) => active.some((user) => user.id === id));
}

/** A finished check with its frozen sheet and the criteria that did not pass. */
export async function failedItems(client: Prisma.TransactionClient, organizationId: string, instanceId: string) {
  const instance = await client.checklistInstance.findFirst({
    where: { id: instanceId, organizationId },
    select: { userId: true, guestName: true, checklistId: true, templateSnapshot: true, checklist: { select: { createdBy: true } } },
  });
  const sheet = (instance?.templateSnapshot as { checklist?: TaskSheet } | null | undefined)?.checklist;
  if (!instance || !sheet) return null;
  const answers = await client.checklistItemResult.findMany({
    where: { instanceId, organizationId },
    select: { itemId: true, checked: true, scaleLevel: true, numberValue: true, answerState: true, comment: true },
  });
  const byItem = new Map(answers.map((answer) => [answer.itemId, answer]));
  return { instance, sheet, byItem, failed: sheet.items.filter((item) => isFailed(sheet, item, byItem.get(item.id))) };
}

/**
 * Creates the tasks of a check that has just been finished, from its frozen copy of the sheet. Safe to call again: a criterion
 * has one task per check. The chosen person gets them; otherwise the checked person, otherwise the author of the sheet.
 */
export async function createFailedItemTasks(client: Prisma.TransactionClient, organizationId: string, instanceId: string, actorId: string, now = new Date()) {
  const found = await failedItems(client, organizationId, instanceId);
  if (!found?.sheet.taskOnFail || found.failed.length === 0) return 0;
  const { instance, sheet, byItem, failed } = found;
  const assigneeId = await firstActive(client, organizationId, [sheet.taskAssigneeId, instance.guestName ? null : instance.userId, instance.checklist.createdBy, actorId]);
  if (!assigneeId) return 0;
  const dueAt = new Date(now.getTime() + (sheet.taskDueDays ?? 3) * DAY_MS);
  const created = await client.checklistTask.createMany({
    data: failed.map((item) => ({
      organizationId, instanceId, itemId: item.id, assigneeId, createdById: actorId, dueAt,
      title: plainText(item.text).slice(0, 500), note: byItem.get(item.id)?.comment ?? null,
    })),
    skipDuplicates: true,
  });
  if (created.count > 0) {
    await client.notification.create({ data: {
      organizationId, userId: assigneeId, type: 'checklist_task_assigned', link: CHECKLIST_TASKS_LINK,
      data: { instanceId, dueDate: dueAt.toISOString().slice(0, 10) },
    } });
  }
  return created.count;
}
