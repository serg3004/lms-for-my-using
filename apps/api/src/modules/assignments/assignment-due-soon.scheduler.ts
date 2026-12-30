import { Injectable, Logger } from '@nestjs/common';

import { WorkerLoop } from '../../common/worker-loop.js';
import { PrismaService } from '../../database/prisma.service.js';
import { recipientFilter } from './assignment-notice.js';

const CHECK_INTERVAL_MS = 60 * 60 * 1_000;
/** How long before the due date the learners are reminded. */
const DUE_SOON_LEAD_MS = 3 * 24 * 60 * 60 * 1_000;
const BATCH = 500;

/**
 * Stage 28.7: «Приближается срок» for courses. The worker process (`BACKGROUND_JOBS_RUN_WORKER=true`) reminds the
 * people of an open assignment three days before its due date, once for each due date.
 */
@Injectable()
export class AssignmentDueSoonScheduler extends WorkerLoop {
  private readonly logger = new Logger(AssignmentDueSoonScheduler.name);

  constructor(private readonly prisma: PrismaService) {
    super(CHECK_INTERVAL_MS);
  }

  async run(now = new Date()): Promise<number> {
    let reminded = 0;
    try {
      const due = await this.prisma.assignment.findMany({
        where: { status: 'assigned', deletedAt: null, dueSoonNotifiedAt: null, dueAt: { gt: now, lte: new Date(now.getTime() + DUE_SOON_LEAD_MS) }, course: { deletedAt: null, status: 'published' } },
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        take: BATCH,
        select: { id: true, organizationId: true, courseId: true, userId: true, groupId: true, departmentId: true, includeDescendants: true, dueAt: true, course: { select: { title: true } } },
      });
      for (const assignment of due) {
        const claimed = await this.prisma.assignment.updateMany({ where: { id: assignment.id, dueSoonNotifiedAt: null }, data: { dueSoonNotifiedAt: now } });
        if (claimed.count !== 1 || !assignment.dueAt) continue;
        const people = await this.prisma.user.findMany({
          where: {
            organizationId: assignment.organizationId, deletedAt: null, status: 'active', ...(await recipientFilter(this.prisma, assignment)),
            progress: { none: { organizationId: assignment.organizationId, courseId: assignment.courseId, lessonId: null, deletedAt: null, status: 'completed' } },
          },
          select: { id: true },
        });
        if (people.length === 0) continue;
        await this.prisma.notification.createMany({
          data: people.map((person) => ({
            organizationId: assignment.organizationId, userId: person.id, type: 'assignment_due_soon', link: `/learn/assignments/${assignment.id}`,
            data: { assignmentId: assignment.id, courseTitle: assignment.course.title, dueDate: assignment.dueAt!.toISOString().slice(0, 10) },
          })),
        });
        reminded += people.length;
      }
    } catch (error) {
      this.logger.warn('Due-date reminders failed', error);
    }
    return reminded;
  }
}
