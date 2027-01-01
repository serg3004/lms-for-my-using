import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { AuthService } from '../auth/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';

/** Invitations, activation codes and badges. */
export class UserSignInAccess {
  constructor(
    private readonly authService: AuthService | undefined,
    private readonly invitationScope: OrganizationAccessScopeService,
  ) {}

  getSharedActivationQr(actor: TeamScopeActor, departmentId?: string) {
    return this.authService!.getSharedActivationQr(actor.organizationId, departmentId);
  }

  rotateSharedActivationQr(actor: TeamScopeActor, departmentId?: string) {
    return this.authService!.rotateSharedActivationQr(actor.organizationId, actor.id, departmentId);
  }

  async revokePersonalActivationQr(actor: TeamScopeActor, userId: string) {
    await this.authService!.changePersonalActivationQr(userId, actor.organizationId, actor.id, await this.invitationScope.user(actor), false);
    return { revoked: true };
  }

  async issuePersonalActivationQrs(actor: TeamScopeActor, userIds: string[]) {
    const scope = await this.invitationScope.user(actor);
    const seen = [...new Set(userIds)];
    const items = [];
    for (const userId of seen) {
      try {
        const issued = await this.authService!.changePersonalActivationQr(userId, actor.organizationId, actor.id, scope, true);
        if (issued) items.push({ userId, ...issued });
      } catch (error) {
        if (!(error instanceof NotFoundException || error instanceof ConflictException)) throw error;
      }
    }
    return { items, skipped: seen.length - items.length };
  }

  /** PR 506: a person outside the actor's scope, or one who cannot carry a badge (management roles, custom roles), is skipped. */
  async issueBadges(actor: TeamScopeActor, userIds: string[]) {
    const scope = await this.invitationScope.user(actor);
    const seen = [...new Set(userIds)];
    const items = [];
    for (const userId of seen) {
      try {
        items.push(await this.authService!.issueBadge(userId, actor.organizationId, actor.id, scope));
      } catch (error) {
        if (!(error instanceof NotFoundException || error instanceof ConflictException)) throw error;
      }
    }
    return { items, skipped: seen.length - items.length };
  }

  async badgeState(actor: TeamScopeActor, userId: string) {
    return this.authService!.badgeStateFor(userId, actor.organizationId, await this.invitationScope.user(actor));
  }

  revokeBadge(actor: TeamScopeActor, userId: string) {
    return this.invitationScope.user(actor).then((scope) => this.authService!.revokeBadge(userId, actor.organizationId, actor.id, scope));
  }

  resetBadgePin(actor: TeamScopeActor, userId: string) {
    return this.invitationScope.user(actor).then((scope) => this.authService!.resetBadgePin(userId, actor.organizationId, actor.id, scope));
  }

  async resendInvitation(actor: TeamScopeActor, userId: string) {
    return this.authService!.sendInvitation(userId, actor.organizationId, actor.id, await this.invitationScope.user(actor));
  }

  async resendInvitations(actor: TeamScopeActor, userIds: string[]) {
    const scope = await this.invitationScope.user(actor);
    const items = [];
    for (let start = 0; start < userIds.length; start += 5) {
      const batch = await Promise.all(userIds.slice(start, start + 5).map(async (userId) => {
        try {
          return { userId, status: 'sent', ...(await this.authService!.sendInvitation(userId, actor.organizationId, actor.id, scope)) };
        } catch (error) {
          const code = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
          const status = code === HttpStatus.NOT_FOUND ? 'notFound' : code === HttpStatus.TOO_MANY_REQUESTS ? 'rateLimited' : 'failed';
          return { userId, status };
        }
      }));
      items.push(...batch);
    }
    return { items };
  }

  async changeInvitation(actor: TeamScopeActor, userId: string, action: 'revoked' | 'extended') {
    return this.authService!.changeInvitation(userId, actor.organizationId, actor.id, await this.invitationScope.user(actor), action);
  }
}
