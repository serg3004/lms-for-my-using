import { Injectable, Logger } from '@nestjs/common';

import { notifyAdmins } from '../../common/notify-admins.js';
import { WorkerLoop } from '../../common/worker-loop.js';
import { PrismaService } from '../../database/prisma.service.js';
import { recipientFilter } from './assignment-notice.js';

const CHECK_INTERVAL_MS = 10 * 60 * 1_000;
/** How far back an event is still news. */
const ADMIN_NEWS_MS = 24 * 60 * 60 * 1_000;
const BATCH = 500;

/**
 * Stage 28.7: the news of «Уведомления» for administrators. The worker process (`BACKGROUND_JOBS_RUN_WORKER=true`)
 * tells them that a person finished a course and in which departments assignments became overdue. Each event is told once.
 */
@Injectable()
export class AdminNoticesScheduler extends WorkerLoop {
  private readonly logger = new Logger(AdminNoticesScheduler.name);

  constructor(private readonly prisma: PrismaService) {
    super(CHECK_INTERVAL_MS);
  }

  async run(now = new Date()): Promise<number> {
    try {
      return (await this.completedCourses(now)) + (await this.overdueAssignments(now));
    } catch (error) {
      this.logger.warn('Notices for administrators failed', error);
      return 0;
    }
  }

  private async completedCourses(now: Date): Promise<number> {
    const done = await this.prisma.progress.findMany({
      where: { lessonId: null, status: 'completed', deletedAt: null, completedAt: { gt: new Date(now.getTime() - ADMIN_NEWS_MS), lte: now } },
      orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
      take: BATCH,
      select: { id: true, organizationId: true, completedAt: true, course: { select: { title: true } }, user: { select: { firstName: true, lastName: true, email: true } } },
    });
    let written = 0;
    for (const row of done) {
      written += await notifyAdmins(this.prisma, row.organizationId, {
        type: 'course_completed', once: `course_completed:${row.id}`, link: '/admin/results', createdAt: row.completedAt ?? now,
        data: { name: `${row.user.firstName} ${row.user.lastName}`.trim() || row.user.email, courseTitle: row.course.title },
      });
    }
    return written;
  }

  private async overdueAssignments(now: Date): Promise<number> {
    const passed = await this.prisma.assignment.findMany({
      where: { status: { not: 'cancelled' }, deletedAt: null, dueAt: { gt: new Date(now.getTime() - ADMIN_NEWS_MS), lte: now }, course: { deletedAt: null, status: 'published' } },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: BATCH,
      select: { id: true, organizationId: true, courseId: true, userId: true, groupId: true, departmentId: true, includeDescendants: true },
    });
    const departments = new Map<string, { organizationId: string; name: string }>();
    for (const assignment of passed) {
      const recipients = await recipientFilter(this.prisma, assignment);
      // A department assignment counts only the departments it reaches, not other places the person also belongs to.
      const reached = 'departmentMemberships' in recipients ? recipients.departmentMemberships!.some : { organizationId: assignment.organizationId, effectiveTo: null };
      const late = await this.prisma.departmentMembership.findMany({
        where: {
          ...reached,
          user: {
            deletedAt: null, status: 'active', ...recipients,
            progress: { none: { organizationId: assignment.organizationId, courseId: assignment.courseId, lessonId: null, deletedAt: null, status: 'completed' } },
          },
        },
        select: { departmentId: true, department: { select: { name: true } } },
        distinct: ['departmentId'],
      });
      for (const row of late) departments.set(row.departmentId, { organizationId: assignment.organizationId, name: row.department.name });
    }
    let written = 0;
    const day = now.toISOString().slice(0, 10);
    for (const [departmentId, department] of departments) {
      written += await notifyAdmins(this.prisma, department.organizationId, {
        type: 'assignments_overdue', once: `assignments_overdue:${departmentId}:${day}`, link: '/admin/assignments',
        data: { departmentId, department: department.name },
      });
    }
    return written;
  }
}
