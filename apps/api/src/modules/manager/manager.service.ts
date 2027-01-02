import { Injectable } from '@nestjs/common';

import { expectedAssignee, withoutArchived } from '../../common/expected-assignee.js';
import { currentTime } from '../../common/clock.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ManagerTeamScope, isManagerTeamScoped, normalizeActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { tallyDeadlines, tallyProgress, teamMembers } from './team-summary.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DUE_SOON_WINDOW_DAYS = 7;
const UPCOMING_DEADLINES_LIMIT = 5;

/** A head's team does not include the head, although they belong to the department themselves. */
const withoutHead = (actor: TeamScopeActor) => (isManagerTeamScoped(actor) ? { NOT: { id: actor.id } } : {});
const withoutOwn = <T extends { userId: string | null }>(actor: TeamScopeActor, rows: T[]) => rows.filter((row) => !isManagerTeamScoped(actor) || row.userId !== actor.id);

@Injectable()
export class ManagerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly orgAccessScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma, teamScope),
  ) {}

  // "My team" unifies every relation that currently grants manager scope (ManagerGroup +
  // DepartmentManager DIRECT, see OrganizationAccessScopeService) -- not just Group, per PR 278.
  async getTeamSummary(actorInput: TeamScopeActor | string) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const now = currentTime();
    const dueSoonAt = new Date(now.getTime() + DUE_SOON_WINDOW_DAYS * MS_PER_DAY);

    const teamUsers = await this.prisma.user.findMany({
      where: { organizationId, ...(await this.orgAccessScope.user(actor)), ...withoutHead(actor), deletedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true, status: true, memberships: { select: { role: true } } },
      orderBy: { firstName: 'asc' },
    });
    const memberIds = teamUsers.map((user) => user.id);

    const [progressRows, attemptRows, assignmentRows] = await this.teamRows(actor, memberIds);

    const progress = tallyProgress(progressRows);

    const totalLessonsByCourse = await this.prisma.lesson.groupBy({
      by: ['courseId'],
      where: { organizationId, courseId: { in: [...new Set(progressRows.map((row) => row.courseId))] }, status: 'published', deletedAt: null },
      _count: { _all: true },
    });
    const totalLessonsByCourseId = new Map(totalLessonsByCourse.map((row) => [row.courseId, row._count._all]));

    const deadlines = tallyDeadlines(withoutOwn(actor, withoutArchived(assignmentRows, teamUsers)), now, dueSoonAt);
    const { members, completionRate } = teamMembers(teamUsers, progress, totalLessonsByCourseId, deadlines.overdueByUser);
    const avgTeamScore =
      attemptRows.length > 0 ? Math.round(attemptRows.reduce((sum, attempt) => sum + attempt.percentage, 0) / attemptRows.length) : null;

    return {
      membersCount: teamUsers.length,
      completionRate,
      dueThisWeekCount: deadlines.dueThisWeekCount,
      overdueCount: deadlines.overdueCount,
      avgTeamScore,
      upcomingDeadlines: deadlines.upcomingDeadlines.slice(0, UPCOMING_DEADLINES_LIMIT),
      overdueAssignments: deadlines.overdueAssignments,
      members,
    };
  }

  private async teamRows(actor: TeamScopeActor, memberIds: string[]) {
    const organizationId = actor.organizationId;
    return Promise.all([
      this.prisma.progress.findMany({
        where: {
          organizationId,
          userId: { in: memberIds },
          deletedAt: null,
          lessonId: { not: null },
          lesson: { status: 'published', deletedAt: null },
        },
        select: { userId: true, courseId: true, lessonId: true, status: true },
      }),
      this.prisma.assessmentAttempt.findMany({
        where: { organizationId, countsTowardResults: true, assessment: { mode: 'graded' }, userId: { in: memberIds }, deletedAt: null, completedAt: { not: null } },
        select: { percentage: true },
      }),
      this.prisma.assignment.findMany({
        where: { organizationId, ...(await this.orgAccessScope.assignment(actor)), deletedAt: null },
        select: {
          id: true,
          userId: true,
          groupId: true,
          status: true,
          dueAt: true,
          course: { select: { title: true } },
          group: { select: { name: true } },
        },
      }),
    ]);
  }

  async sendOverdueReminders(actorInput: TeamScopeActor | string, assignmentIds: string[]) {
    const actor = normalizeActor(actorInput);
    const now = currentTime();
    const assignments = await this.prisma.assignment.findMany({
      where: {
        id: { in: assignmentIds },
        organizationId: actor.organizationId,
        ...(await this.orgAccessScope.assignment(actor)),
        deletedAt: null,
        status: 'assigned',
        dueAt: { lt: now },
        AND: [expectedAssignee],
      },
      select: {
        id: true,
        course: { select: { title: true } },
        userId: true,
        group: {
          select: {
            members: {
              where: { organizationId: actor.organizationId, deletedAt: null, user: { deletedAt: null } },
              select: { userId: true },
            },
          },
        },
      },
    });
    const byId = new Map(assignments.map((assignment) => [assignment.id, assignment]));
    const results: { assignmentId: string; status: 'sent' | 'failed'; recipients?: number; reason?: 'not_applicable' | 'no_recipients' }[] = [];

    for (const assignmentId of assignmentIds) {
      const assignment = byId.get(assignmentId);
      if (!assignment) {
        results.push({ assignmentId, status: 'failed', reason: 'not_applicable' });
        continue;
      }
      const recipientIds = [...new Set(assignment.userId ? [assignment.userId] : (assignment.group?.members ?? []).map((item) => item.userId))];
      if (recipientIds.length === 0) {
        results.push({ assignmentId, status: 'failed', reason: 'no_recipients' });
        continue;
      }
      await this.prisma.notification.createMany({
        data: recipientIds.map((userId) => ({
          organizationId: actor.organizationId,
          userId,
          type: 'manager_overdue_reminder',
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
}
