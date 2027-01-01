import type { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, HttpException, HttpStatus, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { type InvitationAcceptInput } from './auth.schemas.js';
import { hashPassword } from './passwords.js';
import { loadCustomTexts } from '../../common/custom-texts.js';
import { buildInvitationMail, createInvitationToken, hashInvitationToken, invitationLifetimeDays, invitationLifetimeMs, announceJoined } from './user-invitation.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { invitationResendIntervalMs, invitationOrder, type InvitationUser, lockInvitationUser, logoutAccepted } from './auth-service-types.js';
import type { AuthPasswords } from './auth-passwords.js';

/** Invitations: sending, changing and accepting. */
export class AuthInvitations {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: Logger,
    private readonly passwords: AuthPasswords,
  ) {}

  /**
   * PR 487: one-time invitation link for a user created without a password (status `invited`). Earlier unused links
   * are revoked. The mail is written in the invited person's language; if mail is not set up or sending fails, the
   * caller gets the link once to hand over (nobody can read it afterwards, only its hash is stored).
   */
  async issueInvitationFor(
    user: InvitationUser,
    createdById: string | null,
  ) {
    return this.sendInvitation(user.id, user.organizationId, createdById);
  }

  /** `mail: false` (PR 503) skips the email: the caller passes the link on through another channel and gets it back once. */
  async sendInvitation(userId: string, organizationId: string, actorId: string | null, scope?: Prisma.UserWhereInput, { mail = true } = {}) {
    const deliver = await this.prisma.$transaction(async (tx) => {
      const user = await this.findLockedInvitationUser(tx, userId, organizationId, scope);
      const now = new Date();
      const where = { userId, organizationId, activationQr: false };
      const previous = await tx.userInvitation.findFirst({
        where,
        orderBy: invitationOrder,
        select: { createdAt: true, sendCount: true },
      });
      if (scope && previous && now.getTime() - previous.createdAt.getTime() < invitationResendIntervalMs) {
        throw new HttpException('Invitation was sent recently', HttpStatus.TOO_MANY_REQUESTS);
      }
      await tx.userInvitation.updateMany({ where: { ...where, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
      const deliver = await this.prepareInvitationFor(user, actorId, tx, {
        createdAt: now, sendCount: (previous?.sendCount ?? 0) + 1, mail,
      });
      if (scope) await this.recordInvitationChange(tx, where, actorId, 'resent');
      return deliver;
    });
    return deliver();
  }

  /** Persist the invitation in the caller's user-creation transaction; send only after commit. */
  async prepareInvitationFor(
    user: InvitationUser,
    createdById: string | null,
    tx: Prisma.TransactionClient,
    { createdAt = new Date(), sendCount = 1, mail = true } = {},
  ) {
    const invitation = createInvitationToken();
    const expiresAt = new Date(createdAt.getTime() + invitationLifetimeMs);
    await tx.userInvitation.create({
      data: { userId: user.id, organizationId: user.organizationId, tokenHash: invitation.hash, expiresAt, createdById, createdAt, sendCount },
    });
    return () => this.deliverInvitation(user, invitation.token, expiresAt, mail);
  }

  private async deliverInvitation(
    user: InvitationUser,
    token: string, expiresAt: Date, mail = true,
  ) {
    const frontend = (process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '');
    const organization = await this.prisma.organization.findUnique({ where: { id: user.organizationId }, select: { name: true, slug: true } });
    const link = `${frontend}/invitation?token=${token}${organization?.slug ? `&org=${encodeURIComponent(organization.slug)}` : ''}`; // the sign-in page opens filled in
    let delivered = false;
    if (mail && isMailConfigured()) {
      try {
        const mailText = buildInvitationMail(user.locale, {
          firstName: user.firstName,
          organizationName: organization?.name ?? '',
          link,
          days: invitationLifetimeDays,
        }, await loadCustomTexts(this.prisma, user.organizationId));
        await sendMail({ to: user.email, ...mailText });
        delivered = true;
      } catch {
        // Provider errors can contain the link and the recipient's address.
        this.logger.warn('Invitation delivery failed');
      }
    }
    return { delivered, expiresAt, ...(delivered ? {} : { inviteUrl: link }) };
  }

  async changeInvitation(
    userId: string, organizationId: string, actorId: string, scope: Prisma.UserWhereInput, action: 'revoked' | 'extended',
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.findLockedInvitationUser(tx, userId, organizationId, scope);
      const now = new Date();
      const where = { userId, organizationId, activationQr: false, usedAt: null, revokedAt: null };
      if (action === 'revoked') {
        const result = await tx.userInvitation.updateMany({ where, data: { revokedAt: now } });
        if (result.count) await this.recordInvitationChange(tx, where, actorId, action);
        return { expiresAt: null };
      }
      const latest = await tx.userInvitation.findFirst({
        where: { userId, organizationId, activationQr: false }, orderBy: invitationOrder,
        select: { id: true, usedAt: true, revokedAt: true, expiresAt: true },
      });
      if (!latest || latest.usedAt || latest.revokedAt || latest.expiresAt <= now) {
        throw new ConflictException('Only a pending invitation can be extended');
      }
      const expiresAt = new Date(latest.expiresAt.getTime() + invitationLifetimeMs);
      await tx.userInvitation.update({ where: { id: latest.id }, data: { expiresAt } });
      await this.recordInvitationChange(tx, where, actorId, action);
      return { expiresAt };
    });
  }

  async findLockedInvitationUser(
    tx: Prisma.TransactionClient, userId: string, organizationId: string, scope?: Prisma.UserWhereInput,
  ) {
    await lockInvitationUser(tx, userId, organizationId);
    const user = await tx.user.findFirst({
      where: { ...scope, id: userId, organizationId, status: 'invited', deletedAt: null },
      select: { id: true, organizationId: true, email: true, firstName: true, locale: true },
    });
    if (!user) throw new NotFoundException('Invited user not found');
    return user;
  }

  private async recordInvitationChange(
    tx: Prisma.TransactionClient, target: { userId: string; organizationId: string }, actorId: string | null,
    action: 'resent' | 'revoked' | 'extended',
  ) {
    await tx.auditLog.create({
      data: {
        organizationId: target.organizationId, actorId, action: `user.invitation.${action}`,
        targetType: 'user', targetId: target.userId, summary: `Invitation ${action}`,
      },
    });
  }

  /** Public: sets the password from an invitation link. A missing, used, revoked or expired link all answer the same way. */
  async acceptInvitation(input: InvitationAcceptInput) {
    const now = new Date();
    const invitation = await this.prisma.userInvitation.findUnique({
      where: { tokenHash: hashInvitationToken(input.token), activationQr: false },
      select: { id: true, userId: true, organizationId: true, expiresAt: true, usedAt: true, revokedAt: true, user: { select: { status: true, deletedAt: true } } },
    });
    if (!invitation || invitation.usedAt || invitation.revokedAt || invitation.expiresAt <= now || invitation.user.status !== 'invited' || invitation.user.deletedAt) {
      throw new BadRequestException('Invalid or expired invitation');
    }
    const invitedUser = await this.prisma.user.findUnique({
      where: { id: invitation.userId },
      select: { id: true, organizationId: true, email: true, firstName: true, lastName: true, middleName: true, passwordHash: true },
    });
    if (!invitedUser) throw new BadRequestException('Invalid or expired invitation');
    // The link stays usable after a refused password, so the person can try again.
    await this.passwords.assertPasswordAllowed(invitedUser, input.password, { checkReuse: false });
    const passwordHash = await hashPassword(input.password);

    await this.prisma.$transaction(async (transaction) => {
      await lockInvitationUser(transaction, invitation.userId, invitation.organizationId);
      const activeInvitation = await transaction.user.findFirst({
        where: { id: invitation.userId, organizationId: invitation.organizationId, status: 'invited', deletedAt: null },
        select: { id: true },
      });
      if (!activeInvitation) throw new BadRequestException('Invalid or expired invitation');
      const acceptedAt = new Date();
      const consumed = await transaction.userInvitation.updateMany({
        where: { id: invitation.id, usedAt: null, revokedAt: null, expiresAt: { gt: acceptedAt } },
        data: { usedAt: acceptedAt },
      });
      if (consumed.count !== 1) throw new BadRequestException('Invalid or expired invitation');
      await transaction.userInvitation.updateMany({
        where: { userId: invitation.userId, organizationId: invitation.organizationId, usedAt: null, revokedAt: null },
        data: { revokedAt: acceptedAt },
      });
      await transaction.user.update({ where: { id: invitation.userId }, data: { passwordHash, passwordChangedAt: new Date(), status: 'active', mustChangePassword: false, temporaryPasswordExpiresAt: null, temporaryPasswordUsedAt: null } });
      await transaction.auditLog.create({
        data: {
          organizationId: invitation.organizationId,
          actorId: invitation.userId,
          action: 'user.invitation.accepted',
          targetType: 'user',
          targetId: invitation.userId,
          summary: 'The invited user set a password and activated the account',
        },
      });
    });

    return announceJoined(this.prisma, this.logger, invitedUser, logoutAccepted);
  }
}
