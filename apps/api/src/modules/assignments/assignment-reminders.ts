import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';

/** Stage 27.10: the people an assignment is for: its learner, or the members of its group. */
export function recipientsOf(assignment: { userId: string | null; group: { members: { userId: string }[] } | null }): string[] {
  return [...new Set(assignment.userId ? [assignment.userId] : (assignment.group?.members ?? []).map((item) => item.userId))];
}

const reminderSelect = (organizationId: string) => ({
  id: true,
  userId: true,
  course: { select: { title: true } },
  group: {
    select: {
      members: {
        where: { organizationId, deletedAt: null, user: { deletedAt: null } },
        select: { userId: true },
      },
    },
  },
} as const);

type Result = { assignmentId: string; status: 'sent' | 'failed'; recipients?: number; reason?: 'not_applicable' | 'no_recipients' };

/** `scope` keeps the assignments within what the actor may touch; an id outside it counts as not applicable. */
export async function sendAssignmentReminders(prisma: PrismaService, organizationId: string, scope: Prisma.AssignmentWhereInput, assignmentIds: string[]) {
  const assignments = await prisma.assignment.findMany({
    where: {
      id: { in: assignmentIds },
      organizationId,
      ...scope,
      deletedAt: null,
      status: 'assigned',
    },
    select: reminderSelect(organizationId),
  });
  const byId = new Map(assignments.map((assignment) => [assignment.id, assignment]));
  const results: Result[] = [];

  for (const assignmentId of assignmentIds) {
    const assignment = byId.get(assignmentId);
    if (!assignment) {
      results.push({ assignmentId, status: 'failed', reason: 'not_applicable' });
      continue;
    }
    const recipientIds = recipientsOf(assignment);
    if (recipientIds.length === 0) {
      results.push({ assignmentId, status: 'failed', reason: 'no_recipients' });
      continue;
    }
    await prisma.notification.createMany({
      data: recipientIds.map((userId) => ({
        organizationId,
        userId,
        type: 'assignment_reminder',
        data: { assignmentId, courseTitle: assignment.course.title },
        link: `/learn/assignments/${assignmentId}`,
      })),
    });
    results.push({ assignmentId, status: 'sent', recipients: recipientIds.length });
  }

  return {
    sent: results.filter((result) => result.status === 'sent').length,
    failed: results.filter((result) => result.status === 'failed').length,
    results,
  };
}
