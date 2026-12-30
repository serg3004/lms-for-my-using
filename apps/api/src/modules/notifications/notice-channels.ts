import type { PrismaService } from '../../database/prisma.service.js';
import { DEFAULT_MATRIX, type PreferenceMatrix } from './escalation.schemas.js';

/**
 * Which column of the «Каналы» table a notice belongs to: 0 = course assigned, 1 = deadline near, 2 = result of a check.
 * A type that is not listed cannot be switched off (security, messages of people, system notices). Escalations pick
 * their own channel in the rule, so they are not listed here.
 */
export const NOTICE_COLUMNS: Readonly<Record<string, 0 | 1 | 2>> = {
  assessment_assigned: 0,
  assignment_new: 0,
  checklist_instance_transferred: 0,
  checklist_session_rescheduled: 0,
  checklist_session_scheduled: 0,
  checklist_scheduled: 0,
  checklist_task_assigned: 0,
  longread_assigned: 0,
  longread_reset: 0,
  remedial_assigned: 0,
  remedial_recheck: 0,
  remedial_recheck_observer: 0,
  longread_schedule_failed: 1,
  longread_schedule_published: 2,
  assessment_due_soon: 1,
  assessment_review_due: 1,
  assignment_due_changed: 1,
  assignment_due_soon: 1,
  assignment_reminder: 1,
  certificate_expiring: 1,
  checklist_session_incomplete_after_start_reminder: 1,
  checklist_session_pre_start_reminder: 1,
  longread_due_soon: 1,
  manager_overdue_reminder: 1,
  assessment_failed: 2,
  assessment_passed: 2,
  assessment_returned: 2,
  checklist_session_completed: 2,
  checklist_task_accepted: 2,
  checklist_task_done: 2,
  checklist_task_returned: 2,
  work_accepted: 2,
  work_returned: 2,
  work_submitted: 2,
};

export type NoticeChannel = keyof PreferenceMatrix;

/** The choice of each person; whoever has not changed anything gets the standard one. */
export async function noticeMatrices(prisma: PrismaService, organizationId: string, userIds: string[]): Promise<Map<string, PreferenceMatrix>> {
  const rows = userIds.length === 0 ? [] : await prisma.notificationPreference.findMany({
    where: { organizationId, userId: { in: userIds } },
    select: { userId: true, matrix: true },
  });
  const saved = new Map(rows.map((row) => [row.userId, row.matrix as PreferenceMatrix]));
  return new Map(userIds.map((userId) => [userId, saved.get(userId) ?? DEFAULT_MATRIX]));
}

export function allowsNotice(matrix: PreferenceMatrix, channel: NoticeChannel, type: string): boolean {
  const column = NOTICE_COLUMNS[type];
  return column === undefined || matrix[channel][column] === 1;
}

export async function wantsNotice(prisma: PrismaService, organizationId: string, userId: string, channel: NoticeChannel, type: string): Promise<boolean> {
  if (NOTICE_COLUMNS[type] === undefined) return true; // Nothing to ask: this kind has no switch.
  const matrices = await noticeMatrices(prisma, organizationId, [userId]);
  return allowsNotice(matrices.get(userId) ?? DEFAULT_MATRIX, channel, type);
}

/** The types this person has switched off for the list inside the app. */
export function hiddenInApp(matrix: PreferenceMatrix): string[] {
  return Object.keys(NOTICE_COLUMNS).filter((type) => !allowsNotice(matrix, 'app', type));
}
