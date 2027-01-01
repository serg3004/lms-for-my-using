import type { Prisma } from '@prisma/client';
import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { hasNoEmail } from '../../common/no-email.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { linkTextsFor } from './link-messages.js';
import { TelegramDeliveryService, type DeliveryKind } from './telegram-delivery.service.js';
import { UserRegistrarAccess } from './user-registrar-access.js';
import type { UserDirectory } from './user-directory.js';

/** Sending a link to people by mail or Telegram. */
export class UserLinks {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly registrars: UserRegistrarAccess,
    private readonly scopes: { teamScope: ManagerTeamScope; invitationScope: OrganizationAccessScopeService },
    private readonly services: { telegram: TelegramDeliveryService | undefined; directory: UserDirectory },
  ) {}

  /** PR 503: whether the Telegram channel is set up and switched on for the organization. */
  telegramStatus(actor: TeamScopeActor) {
    if (!this.services.telegram) throw new ConflictException('Telegram delivery is not available');
    return this.services.telegram.status(actor.organizationId);
  }

  /** PR 503: the last Telegram sends to a person the caller may see. */
  async telegramHistory(actor: TeamScopeActor, userId: string) {
    if (!this.services.telegram) throw new ConflictException('Telegram delivery is not available');
    await this.services.directory.getUser(userId, actor);
    return this.services.telegram.history(actor.organizationId, userId);
  }

  /** PR 503: sends an invitation (to people the caller may invite) or a temporary password (to people the caller may reset) through Telegram. */
  async sendToTelegram(actor: TeamScopeActor, userId: string, kind: DeliveryKind) {
    if (!this.services.telegram) throw new ConflictException('Telegram delivery is not available');
    const where = kind === 'invitation'
      ? await this.scopes.invitationScope.user(actor)
      : { ...this.scopes.teamScope.user(actor), ...this.registrars.writeWhere(await this.registrars.resolve(actor), actor) };
    return this.services.telegram.send(actor, userId, kind, where);
  }

  /**
   * PR 572: sends a link to a person by e-mail or through Telegram: the page that explains how to install the app, or
   * one check (only to the observer of that check). The link carries no secret; opening a check still needs the sign-in and its rights.
   */
  async sendLink(actor: TeamScopeActor, userId: string, input: { channel: 'email' | 'telegram'; sessionId?: string }) {
    const where = { ...this.scopes.teamScope.user(actor), ...this.registrars.writeWhere(await this.registrars.resolve(actor), actor) };
    let path: string | null = null;
    if (input.sessionId) {
      const session = await this.prisma.checklistSession.findFirst({ where: { id: input.sessionId, organizationId: actor.organizationId, observerId: userId }, select: { id: true } });
      if (!session) throw new NotFoundException('Check not found for this person');
      path = `/instructor/checklists/sessions/${session.id}`;
    }
    if (input.channel === 'telegram') {
      if (!this.services.telegram) throw new ConflictException('Telegram delivery is not available');
      return this.services.telegram.sendLink(actor, userId, path ? { kind: 'session_link', path } : { kind: 'install_link' }, where);
    }
    return this.sendLinkByMail(actor, userId, where, path);
  }

  private async sendLinkByMail(actor: TeamScopeActor, userId: string, where: Prisma.UserWhereInput, path: string | null) {
    if (!isMailConfigured()) throw new ConflictException('E-mail delivery is not configured');
    const user = await this.findRecipient(actor, userId, where, path !== null);
    const kind = path ? 'session_link' : 'install_link';
    const recent = await this.prisma.messageDelivery.count({ where: { organizationId: user.organizationId, userId, channel: 'email', kind, createdAt: { gt: new Date(Date.now() - 60_000) } } });
    if (recent > 0) throw new HttpException('A message was sent to this person a moment ago', HttpStatus.TOO_MANY_REQUESTS);
    const texts = await linkTextsFor(this.prisma, user);
    const link = `${(process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '')}${path ?? '/install'}`;
    let status: 'sent' | 'failed' = 'sent';
    try {
      await sendMail({ to: user.email, subject: path ? texts.sessionSubject : texts.installSubject, text: (path ? texts.session : texts.install)({ firstName: user.firstName, link }) });
    } catch {
      status = 'failed';
    }
    await this.prisma.messageDelivery.create({ data: { organizationId: user.organizationId, userId, channel: 'email', kind, status, errorCode: status === 'failed' ? 'mail' : null, createdById: actor.id } });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: actor.id, action: `user.link_${status}`, targetType: 'user', targetId: userId,
      summary: `E-mail ${kind} ${status}`, metadata: { channel: 'email', kind },
    });
    return status === 'sent' ? { status: 'sent' as const } : { status: 'failed' as const, reason: 'mail' };
  }

  /** A person with a mailbox who can use the link: one still invited gets only the page about installing. */
  private async findRecipient(actor: TeamScopeActor, userId: string, where: Prisma.UserWhereInput, forSession: boolean) {
    const user = await this.prisma.user.findFirst({
      where: { ...where, id: userId, organizationId: actor.organizationId, deletedAt: null },
      select: { id: true, organizationId: true, email: true, firstName: true, locale: true, status: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (hasNoEmail(user.email)) throw new ConflictException('The person has no mailbox');
    if (user.status !== 'active' && !(user.status === 'invited' && !forSession)) throw new ConflictException('The person cannot receive this link');
    return user;
  }
}
