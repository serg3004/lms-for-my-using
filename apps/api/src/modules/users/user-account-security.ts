import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { loginProtection } from '../../common/observability/metrics.js';
import { AuthService } from '../auth/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { UserRegistrarAccess } from './user-registrar-access.js';

/** Passwords, locks, sessions and the second factor of a person. */
export class UserAccountSecurity {
  constructor(
    private readonly registrars: UserRegistrarAccess,
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope,
    private readonly authService: AuthService | undefined,
    private readonly auditLog: AuditLogService,
  ) {}

  /** Administrator (or a holder of `user.reset-password`) issues a one-time reset link for a user in their scope. */
  async resetUserPassword(userId: string, actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, ...this.teamScope.user(actor), ...this.registrars.writeWhere(registrar, actor), deletedAt: null },
      select: { id: true, organizationId: true, email: true, status: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.status !== 'active') throw new ConflictException('Password can be reset only for an active user');
    if (!this.authService) throw new ConflictException('Password reset is not available');

    const issued = await this.authService.issuePasswordResetFor(user);
    await this.auditLog.record({
      organizationId,
      actorId: actor.id,
      action: 'user.password_reset_issued',
      targetType: 'user',
      targetId: userId,
      summary: `Issued a password reset for ${user.email}`,
      metadata: { delivered: issued.delivered, ...(registrar ? { delegated: registrar.scope } : {}) },
    });
    return issued;
  }

  /** PR 493: accounts locked by failed sign-ins right now, inside the caller's scope. */
  async listLockedUsers(actor: TeamScopeActor) {
    const registrar = await this.registrars.resolve(actor);
    return this.prisma.user.findMany({
      where: {
        organizationId: actor.organizationId,
        ...this.teamScope.user(actor),
        ...this.registrars.writeWhere(registrar, actor),
        deletedAt: null,
        loginLockedUntil: { gt: new Date() },
      },
      select: { id: true, email: true, firstName: true, lastName: true, middleName: true, loginLockedUntil: true },
      orderBy: { loginLockedUntil: 'desc' },
      take: 200,
    });
  }

  /** PR 493: lifts the lock early and forgets the failed attempts; the person can sign in with the right password at once. */
  async unlockUser(userId: string, actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, ...this.teamScope.user(actor), ...this.registrars.writeWhere(registrar, actor), deletedAt: null },
      select: { id: true, email: true },
    });
    if (!user) throw new NotFoundException('User not found');

    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId, organizationId }, data: { loginLockedUntil: null } }),
      this.prisma.loginAttempt.deleteMany({ where: { userId } }),
    ]);
    loginProtection.inc({ event: 'unlocked' });
    await this.auditLog.record({
      organizationId,
      actorId: actor.id,
      action: 'user.login_unlocked',
      targetType: 'user',
      targetId: userId,
      summary: `Lifted the sign-in lock of ${user.email}`,
      metadata: registrar ? { delegated: registrar.scope } : {},
    });
    return { unlocked: true };
  }

  /** PR 494: the last sign-ins and the open sessions of a user in the caller's scope. */
  async getLoginHistory(userId: string, actor: TeamScopeActor) {
    await this.findUserInScope(userId, actor);
    const now = new Date();
    const [events, sessions] = await Promise.all([
      this.prisma.loginEvent.findMany({
        where: { userId, organizationId: actor.organizationId },
        select: { id: true, outcome: true, deviceLabel: true, ipMasked: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.session.findMany({
        where: { userId, organizationId: actor.organizationId, revokedAt: null, OR: [{ refreshExpiresAt: { gt: now } }, { refreshExpiresAt: null, expiresAt: { gt: now } }] },
        select: { id: true, deviceLabel: true, ipMasked: true, createdAt: true, lastActiveAt: true },
        orderBy: { lastActiveAt: 'desc' },
        take: 100,
      }),
    ]);
    return { events, sessions };
  }

  /** Stage 27.19: a person lost the phone with the authenticator; the app is removed and their open sessions end. */
  async resetTwoFactor(userId: string, actor: TeamScopeActor) {
    const user = await this.findUserInScope(userId, actor);
    if (!this.authService) throw new ConflictException('Two-step sign-in is not available');
    return this.authService.resetTwoFactor({ id: user.id, organizationId: actor.organizationId }, actor.id);
  }

  /** PR 494: ends one session of a user in the caller's scope. */
  async revokeUserSession(userId: string, sessionId: string, actor: TeamScopeActor) {
    const user = await this.findUserInScope(userId, actor);
    const result = await this.prisma.session.updateMany({ where: { id: sessionId, userId, organizationId: actor.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (result.count === 0) throw new NotFoundException('Session not found');
    await this.recordSessionsRevoked(actor, user, 1);
    return { revoked: 1 };
  }

  /** PR 494: ends every session of a user in the caller's scope. */
  async revokeAllUserSessions(userId: string, actor: TeamScopeActor) {
    const user = await this.findUserInScope(userId, actor);
    const result = await this.prisma.session.updateMany({ where: { userId, organizationId: actor.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.recordSessionsRevoked(actor, user, result.count);
    return { revoked: result.count };
  }

  private async findUserInScope(userId: string, actor: TeamScopeActor) {
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: actor.organizationId, ...this.teamScope.user(actor), ...this.registrars.writeWhere(registrar, actor), deletedAt: null },
      select: { id: true, email: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private recordSessionsRevoked(actor: TeamScopeActor, user: { id: string; email: string }, count: number) {
    return this.auditLog.record({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'user.sessions_revoked',
      targetType: 'user',
      targetId: user.id,
      summary: `Ended ${count} session(s) of ${user.email}`,
      metadata: { count },
    });
  }

  /** PR 489: a temporary password for an active user in the caller's scope; shown once, never written to the audit log. */
  async issueTemporaryPassword(userId: string, actor: TeamScopeActor) {
    const organizationId = actor.organizationId;
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, ...this.teamScope.user(actor), ...this.registrars.writeWhere(registrar, actor), deletedAt: null },
      select: { id: true, organizationId: true, email: true, firstName: true, lastName: true, middleName: true, status: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.status !== 'active') throw new ConflictException('A temporary password can be issued only for an active user');
    if (user.id === actor.id) throw new ConflictException('Use "change password" for your own account');
    if (!this.authService) throw new ConflictException('Temporary passwords are not available');

    const issued = await this.authService.issueTemporaryPasswordFor(user);
    await this.auditLog.record({
      organizationId,
      actorId: actor.id,
      action: 'user.temporary_password_issued',
      targetType: 'user',
      targetId: userId,
      summary: `Issued a temporary password for ${user.email}`,
      metadata: { expiresAt: issued.expiresAt.toISOString(), ...(registrar ? { delegated: registrar.scope } : {}) },
    });
    return issued;
  }
}
