import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { assertLibraryFolder } from '../../common/library-folder-check.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ManagerTeamScope, normalizeActor, unrestrictedActor } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { announceAssignment } from './assignment-notice.js';
import { CreateAssignmentInput, UpdateAssignmentStatusInput } from './assignments.schemas.js';

export const assignmentSelect = {
  id: true,
  organizationId: true,
  courseId: true,
  userId: true,
  groupId: true,
  departmentId: true,
  includeDescendants: true,
  folderId: true,
  status: true,
  dueAt: true,
  source: true, progressPercent: true,
  createdAt: true,
  updatedAt: true,
  course: { select: { title: true } },
} as const;

/** Stage 27.10: the people an assignment is for: its learner, or the members of its group. */
function recipientsOf(assignment: { userId: string | null; group: { members: { userId: string }[] } | null }): string[] {
  return [...new Set(assignment.userId ? [assignment.userId] : (assignment.group?.members ?? []).map((item) => item.userId))];
}

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
  ) {}

  async listAssignments(actorInput: TeamScopeActor | string, userId: string | undefined, page: number, pageSize: number, instructorId?: string, folderId?: string | null) {
    const actor = normalizeActor(actorInput);
    const organizationId = actor.organizationId;
    const skip = (page - 1) * pageSize;
    const where = {
      organizationId,
      ...(userId !== undefined ? { userId } : {}),
      ...(instructorId ? { course: { instructors: { some: { instructorId, organizationId, deletedAt: null } } } } : {}),
      ...this.teamScope.assignment(actor),
      ...(folderId !== undefined ? { folderId } : {}),
      deletedAt: null,
    } as const;
    const [items, total] = await Promise.all([
      this.prisma.assignment.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: pageSize, select: assignmentSelect }),
      this.prisma.assignment.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }

  async getAssignment(assignmentId: string, actorInput: TeamScopeActor | string) {
    const actor = normalizeActor(actorInput);
    const assignment = await this.prisma.assignment.findFirst({
      where: {
        id: assignmentId,
        organizationId: actor.organizationId,
        ...this.teamScope.assignment(actor),
        deletedAt: null,
      },
      select: assignmentSelect,
    });

    if (!assignment) {
      throw new NotFoundException('Assignment not found');
    }

    return assignment;
  }

  async createAssignment(input: CreateAssignmentInput, actor: TeamScopeActor = unrestrictedActor(input.organizationId)) {
    await this.ensureCourseExists(input.courseId, input.organizationId);
    await assertLibraryFolder(this.prisma, input.organizationId, 'assignment', input.folderId);

    if (input.userId) {
      await this.ensureUserExists(input.userId, input.organizationId, actor);
    }

    if (input.groupId) {
      await this.ensureGroupExists(input.groupId, input.organizationId, actor);
    }

    if (input.departmentId) {
      await this.ensureDepartmentExists(input.departmentId, input.organizationId);
    }

    const { notify, ...data } = input;
    const created = await this.prisma.assignment.create({ data, select: assignmentSelect });

    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId: actor.id || null,
      action: 'assignment.created',
      targetType: 'assignment',
      targetId: created.id,
      summary: 'Created assignment',
      metadata: {
        courseId: input.courseId,
        userId: input.userId ?? null,
        groupId: input.groupId ?? null,
        departmentId: input.departmentId ?? null,
        includeDescendants: input.includeDescendants,
      },
    });

    if (notify) await announceAssignment(this.prisma, created);
    return created;
  }

  async updateAssignmentStatus(
    assignmentId: string,
    actorInput: TeamScopeActor | string,
    status: UpdateAssignmentStatusInput['status'],
  ) {
    const actor = normalizeActor(actorInput);
    const assignment = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, organizationId: actor.organizationId, ...this.teamScope.assignment(actor), deletedAt: null },
      select: { id: true },
    });

    if (!assignment) {
      throw new NotFoundException('Assignment not found');
    }

    return this.prisma.assignment.update({
      where: { id: assignmentId, organizationId: actor.organizationId },
      data: { status },
      select: assignmentSelect,
    });
  }

  /** Stage 27.10: moves the due date of an assignment that is still open. */
  async updateAssignmentDue(assignmentId: string, actorInput: TeamScopeActor | string, dueAt: Date | null) {
    const actor = normalizeActor(actorInput);
    const assignment = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, organizationId: actor.organizationId, ...this.teamScope.assignment(actor), deletedAt: null },
      select: {
        id: true, status: true, dueAt: true, userId: true, course: { select: { title: true } },
        group: { select: { members: { where: { organizationId: actor.organizationId, deletedAt: null, user: { deletedAt: null } }, select: { userId: true } } } },
      },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    if (assignment.status !== 'assigned') throw new ConflictException('Only an open assignment can change its due date');

    const updated = await this.prisma.assignment.update({
      where: { id: assignmentId, organizationId: actor.organizationId },
      data: { dueAt, ...(dueAt?.getTime() === assignment.dueAt?.getTime() ? {} : { dueSoonNotifiedAt: null }) }, // a new date gets its own «deadline is near» reminder
      select: assignmentSelect,
    });
    await this.auditLog.record({
      organizationId: actor.organizationId,
      actorId: actor.id || null,
      action: 'assignment.due_changed',
      targetType: 'assignment',
      targetId: assignmentId,
      summary: 'Changed assignment due date',
      metadata: { from: assignment.dueAt?.toISOString() ?? null, to: dueAt?.toISOString() ?? null },
    });
    // The learners are told about the new date once (a group goes to its members).
    const recipients = recipientsOf(assignment);
    if (recipients.length > 0 && dueAt?.getTime() !== assignment.dueAt?.getTime()) {
      await this.prisma.notification.createMany({
        data: recipients.map((userId) => ({
          organizationId: actor.organizationId,
          userId,
          type: 'assignment_due_changed',
          data: { assignmentId, courseTitle: assignment.course.title, dueDate: dueAt ? dueAt.toISOString().slice(0, 10) : '—' },
          link: `/learn/assignments/${assignmentId}`,
        })),
      });
    }
    return updated;
  }

  /** Stage 27.10: removes an assignment from the lists; the progress and results of the learner stay. */
  async deleteAssignment(assignmentId: string, actorInput: TeamScopeActor | string) {
    const actor = normalizeActor(actorInput);
    const assignment = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, organizationId: actor.organizationId, ...this.teamScope.assignment(actor), deletedAt: null },
      select: { id: true, courseId: true },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    await this.prisma.assignment.update({
      where: { id: assignmentId, organizationId: actor.organizationId },
      data: { deletedAt: new Date() },
    });
    await this.auditLog.record({
      organizationId: actor.organizationId,
      actorId: actor.id || null,
      action: 'assignment.deleted',
      targetType: 'assignment',
      targetId: assignmentId,
      summary: 'Deleted assignment',
      metadata: { courseId: assignment.courseId },
    });
    return { id: assignmentId, deleted: true };
  }

  /** Stage 27.10: a notification to every learner of the open assignments (a group goes to its members). */
  async sendReminders(actorInput: TeamScopeActor | string, assignmentIds: string[]) {
    const actor = normalizeActor(actorInput);
    const assignments = await this.prisma.assignment.findMany({
      where: {
        id: { in: assignmentIds },
        organizationId: actor.organizationId,
        ...this.teamScope.assignment(actor),
        deletedAt: null,
        status: 'assigned',
      },
      select: {
        id: true,
        userId: true,
        course: { select: { title: true } },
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
      const recipientIds = recipientsOf(assignment);
      if (recipientIds.length === 0) {
        results.push({ assignmentId, status: 'failed', reason: 'no_recipients' });
        continue;
      }
      await this.prisma.notification.createMany({
        data: recipientIds.map((userId) => ({
          organizationId: actor.organizationId,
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

  private async ensureCourseExists(courseId: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }
  }

  private async ensureUserExists(userId: string, organizationId: string, actor: TeamScopeActor) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        ...this.teamScope.user(actor),
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  private async ensureGroupExists(groupId: string, organizationId: string, actor: TeamScopeActor) {
    const group = await this.prisma.group.findFirst({
      where: {
        id: groupId,
        organizationId,
        ...this.teamScope.group(actor),
        deletedAt: null,
      },
      select: { id: true, status: true },
    });

    if (!group) {
      throw new NotFoundException('Group not found');
    }

    if (group.status === 'archived') {
      throw new ConflictException('Cannot assign a course to an archived group');
    }
  }

  // No manager team-scope filter here (unlike ensureUserExists/ensureGroupExists) -- department
  // manager object-scope for assignment creation is deliberately out of scope for PR 277 and
  // belongs to PR 278's OrganizationAccessScopeService.
  private async ensureDepartmentExists(departmentId: string, organizationId: string) {
    const department = await this.prisma.department.findFirst({
      where: { id: departmentId, organizationId },
      select: { id: true, status: true },
    });

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    if (department.status === 'archived') {
      throw new ConflictException('Cannot assign a course to an archived department');
    }
  }
}
