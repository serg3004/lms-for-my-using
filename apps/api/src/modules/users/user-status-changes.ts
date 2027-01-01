import type { UserStatus } from '@prisma/client';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { AuthService } from '../auth/public.js';
import { countOpenObserverSessions, notifyObserverDeactivated } from '../checklists/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { settlePeople } from '../assignment-rules/public.js';
import { syncAllDynamicGroups } from '../groups/public.js';
import { UserRegistrarAccess, assertMayArchive } from './user-registrar-access.js';
import { UpdateUserStatusInput } from './users.schemas.js';
import { userSelect } from './user-list.js';

/** Blocking, archiving and what it touches. */
export class UserStatusChanges {
  constructor(
    private readonly registrars: UserRegistrarAccess,
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope,
    private readonly authService: AuthService | undefined,
    private readonly auditLog: AuditLogService,
  ) {}

  async updateUserStatus(userId: string, actor: TeamScopeActor, status: UpdateUserStatusInput['status'], confirm = false) {
    const organizationId = actor.organizationId;
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, ...this.teamScope.user(actor), ...this.registrars.writeWhere(registrar, actor), deletedAt: null },
      select: { id: true, status: true, lastLoginAt: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const archiving = status === 'archived';
    const restoring = user.status === 'archived' && status === 'active';
    await this.assertStatusChange(actor, { id: userId, status: user.status }, status, confirm);

    // A person who never signed in (still waiting for an invitation) goes back to `invited` and gets a fresh link.
    const restoreAsInvited = restoring && !user.lastLoginAt && (await this.prisma.userInvitation.count({ where: { userId, organizationId } })) > 0;
    const targetStatus: UserStatus = restoreAsInvited ? 'invited' : status;

    const { updatedUser, observerSessions } = await this.writeStatus(organizationId, { id: userId, status: user.status }, status, targetStatus);

    if (targetStatus !== user.status) await this.resettle(organizationId, userId, user.status, targetStatus);

    const orphanedCourses = status !== 'active' ? await this.findSoleInstructorCourses(userId, organizationId) : [];
    const invitation = restoreAsInvited && this.authService
      ? await this.authService.sendInvitation(userId, organizationId, actor.id)
      : undefined;

    await this.auditLog.record({
      organizationId,
      actorId: actor.id,
      action: archiving ? 'user.archived' : restoring ? 'user.restored' : 'user.status_changed',
      targetType: 'user',
      targetId: userId,
      summary: `Set user ${updatedUser.email} status to ${targetStatus}`,
      metadata: { status: targetStatus, observerSessions, ...(registrar ? { delegated: registrar.scope } : {}) },
    });

    return { ...updatedUser, orphanedCourses, observerSessions, ...(invitation ? { invitation } : {}) };
  }

  /** Groups and course rules follow the new status. */
  private async resettle(organizationId: string, userId: string, before: UserStatus, after: UserStatus) {
    if (after === 'active') await settlePeople(this.prisma, organizationId, [userId], before === 'invited' ? 'join' : 'move');
    else await syncAllDynamicGroups(this.prisma, organizationId);
  }

  /** What a status change may not do. */
  private async assertStatusChange(actor: TeamScopeActor, user: { id: string; status: string }, status: UpdateUserStatusInput['status'], confirm: boolean) {
    // PR 495: a manager only blocks; archiving and restoring belong to the administrator. Stage 28.9: «Удалять пользователей» given in the matrix lets archive.
    const archiving = status === 'archived';
    const restoring = user.status === 'archived' && status === 'active';
    if (restoring && !actor.roles.includes('admin')) throw new ForbiddenException('Only an administrator can archive or restore a user');
    if (archiving) await assertMayArchive(this.prisma, actor, user.id);
    if (user.status === 'archived' && status === 'suspended') {
      throw new ConflictException('An archived user must be restored before being blocked');
    }
    // PR 497: nobody blocks themselves or the last active administrator (archiving is checked below).
    if (status === 'suspended' && user.status !== 'suspended') await this.assertMayLeave(actor, user.id, 'block', 'blocked');
    if (archiving && user.status !== 'archived') {
      await this.assertMayLeave(actor, user.id, 'archive', 'archived');
      // The screen reads the impact from GET /users/:id/status-impact and sends `confirm: true` only after the administrator accepts it.
      if (!confirm) throw new ConflictException('Archiving needs confirmation of its impact');
    }
  }

  private async assertMayLeave(actor: TeamScopeActor, userId: string, verb: 'block' | 'archive', done: 'blocked' | 'archived') {
    if (userId === actor.id) throw new ConflictException(`You cannot ${verb} yourself`);
    if (await this.isLastActiveAdmin(userId, actor.organizationId)) throw new ConflictException(`The last active administrator cannot be ${done}`);
  }

  /**
   * PR 346: an observer leaving the active state with open sessions notifies the admins once,
   * in the same transaction as the status change; repeating the same status never re-notifies.
   */
  private writeStatus(organizationId: string, user: { id: string; status: UserStatus }, status: UpdateUserStatusInput['status'], targetStatus: UserStatus) {
    const userId = user.id;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId, organizationId },
        data: { status: targetStatus },
        select: userSelect,
      });
      // PR 493: a blocked user is signed out of every device at once, not when the access token runs out.
      if (targetStatus !== 'active' && targetStatus !== 'invited') {
        await tx.session.updateMany({ where: { userId, organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      const leaving = status !== 'active';
      const open = leaving ? await countOpenObserverSessions(tx, organizationId, userId) : 0;
      if (open > 0 && user.status === 'active') {
        await notifyObserverDeactivated(tx, { organizationId, observerId: userId, sessionCount: open });
      }
      return { updatedUser: updated, observerSessions: open };
    });
  }

  /** True when the user is the only active administrator of the organization (archiving them would lock everyone out). */
  async isLastActiveAdmin(userId: string, organizationId: string): Promise<boolean> {
    const isAdmin = await this.prisma.membership.count({ where: { organizationId, userId, role: 'admin' } });
    if (isAdmin === 0) return false;
    const others = await this.prisma.membership.count({
      where: { organizationId, role: 'admin', userId: { not: userId }, user: { status: 'active', deletedAt: null } },
    });
    return others === 0;
  }

  /** PR 346 / PR 495: what changing the user's status leaves behind, shown before the change is confirmed. */
  async getObserverSessionImpact(userId: string, actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, ...this.teamScope.user(actor), ...this.registrars.writeWhere(registrar, actor), deletedAt: null },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.loadStatusImpact(userId, organizationId);
  }

  private async loadStatusImpact(userId: string, organizationId: string) {
    const now = new Date();
    const [observerSessions, soleInstructorCourses, openAssignments, reportingLines, managedDepartments] = await Promise.all([
      countOpenObserverSessions(this.prisma, organizationId, userId),
      this.findSoleInstructorCourses(userId, organizationId),
      this.prisma.assignment.count({ where: { organizationId, userId, status: 'assigned', deletedAt: null } }),
      this.prisma.reportingLine.count({ where: { organizationId, managerId: userId, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] } }),
      this.prisma.departmentManager.count({ where: { organizationId, userId, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] } }),
    ]);
    return { observerSessions, soleInstructorCourses, openAssignments, subordinates: reportingLines, managedDepartments };
  }

  /** Courses where userId is the only active CourseInstructor — left without an accessible owner once deactivated. */
  private async findSoleInstructorCourses(userId: string, organizationId: string) {
    const courses = await this.prisma.course.findMany({
      where: {
        organizationId,
        deletedAt: null,
        instructors: { some: { instructorId: userId, organizationId, deletedAt: null } },
      },
      select: {
        id: true,
        title: true,
        instructors: { where: { deletedAt: null }, select: { instructorId: true } },
      },
    });

    return courses
      .filter((course) => course.instructors.length === 1)
      .map((course) => ({ id: course.id, title: course.title }));
  }
}
