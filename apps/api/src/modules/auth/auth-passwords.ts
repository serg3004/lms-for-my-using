import { BadRequestException, ForbiddenException, Logger, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { type ChangePasswordInput, type PasswordResetConfirmInput, type PasswordResetRequestInput } from './auth.schemas.js';
import { type JwtClaims, verifyJwt } from './auth.tokens.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { loadCustomTexts } from '../../common/custom-texts.js';
import { passwordDaysLeft } from './password-days-left.js';
import { buildPasswordChangedMail } from './password-changed-mail.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { assertPasswordPolicy, passwordPolicyError } from '../../common/password-policy.js';
import { generateTemporaryPassword, temporaryPasswordLifetimeMs } from '../../common/temporary-password.js';
import { isPasswordReused, loadPasswordPolicy, rememberReplacedPassword } from './password-policy.js';
import { codedError } from '../../common/coded-error.js';
import { kioskRestrictedBody } from './kiosk-routes.js';
import { createPasswordResetToken, hashPasswordResetToken, PasswordResetDelivery, passwordResetLifetimeMs } from './password-reset.js';
import { logoutAccepted } from './auth-service-types.js';
import type { AuthSessions } from './auth-sessions.js';
import type { AuthPeople } from './auth-people.js';

/** Setting, resetting and changing passwords. */
export class AuthPasswords {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: AuthSessions,
    private readonly people: AuthPeople,
    private readonly passwordResetDelivery: PasswordResetDelivery | undefined,
    private readonly logger: Logger,
  ) {}

  /** Stage 28.10: how many days the password of the signed-in person still lasts; null when the organization sets no term. */
  async passwordExpiry(accessToken: string) {
    return passwordDaysLeft(this.prisma, await this.sessions.verifiedClaims(accessToken));
  }

  async requestPasswordReset(input: PasswordResetRequestInput) {
    // An unknown organization name must look exactly like an unknown email: the answer stays "accepted".
    const organizationId = await this.people.resolveLoginOrganizationId(input.organizationId).catch(() => null);
    const user = organizationId && await this.prisma.user.findFirst({
      where: { organizationId, email: input.email, status: 'active', deletedAt: null },
      select: { id: true, organizationId: true, email: true, locale: true },
    });

    if (user) {
      const reset = createPasswordResetToken();
      const expiresAt = new Date(Date.now() + passwordResetLifetimeMs);
      await this.prisma.$transaction([
        this.prisma.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
        this.prisma.passwordResetToken.create({
          data: { userId: user.id, organizationId: user.organizationId, tokenHash: reset.hash, expiresAt },
        }),
      ]);

      // Delivery failures are deliberately hidden so account existence cannot be inferred.
      await this.passwordResetDelivery?.send({ ...user, token: reset.token, expiresAt }, await loadCustomTexts(this.prisma, user.organizationId)).catch(() => undefined);
    }

    return logoutAccepted;
  }

  /**
   * Administrator-initiated reset: the same one-hour single-use link as "forgot password", issued for an
   * already-checked user. The link goes to the user's email when mail is set up; otherwise (or if sending
   * fails) the caller gets it once to hand over, because nobody else can read it afterwards.
   */
  async issuePasswordResetFor(user: { id: string; organizationId: string; email: string; locale?: string }) {
    const reset = createPasswordResetToken();
    const expiresAt = new Date(Date.now() + passwordResetLifetimeMs);
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
      this.prisma.passwordResetToken.create({ data: { userId: user.id, organizationId: user.organizationId, tokenHash: reset.hash, expiresAt } }),
    ]);
    let delivered = false;
    if (this.passwordResetDelivery?.checkReadiness() === 'ok') {
      delivered = await this.passwordResetDelivery.send({ ...user, token: reset.token, expiresAt }, await loadCustomTexts(this.prisma, user.organizationId)).then(() => true, () => false);
    }
    const frontend = (process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '');
    return { delivered, expiresAt, ...(delivered ? {} : { resetUrl: `${frontend}/password-reset?token=${reset.token}` }) };
  }

  /**
   * PR 489: sets a new random temporary password for an active user, ends all their sessions and marks that the
   * next sign-in must lead to choosing their own. The password is returned once and only its hash is stored.
   */
  async issueTemporaryPasswordFor(
    user: { id: string; organizationId: string; email: string; firstName: string; lastName: string; middleName?: string | null; passwordHash?: string },
  ) {
    const policy = await loadPasswordPolicy(this.prisma, user.organizationId);
    const temporaryPassword = generateTemporaryPassword(policy, user);
    const passwordHash = await hashPassword(temporaryPassword);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + temporaryPasswordLifetimeMs);
    await this.prisma.$transaction(async (transaction) => {
      const current = await transaction.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
      await rememberReplacedPassword(transaction, user, current.passwordHash);
      await transaction.user.update({
        where: { id: user.id },
        data: { passwordHash, passwordChangedAt: new Date(), mustChangePassword: true, temporaryPasswordExpiresAt: expiresAt, temporaryPasswordUsedAt: null, loginLockedUntil: null },
      });
      await transaction.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
      await transaction.session.updateMany({ where: { userId: user.id, organizationId: user.organizationId, revokedAt: null }, data: { revokedAt: now } });
    });
    return { temporaryPassword, expiresAt };
  }

  async confirmPasswordReset(input: PasswordResetConfirmInput) {
    const now = new Date();
    const tokenHash = hashPasswordResetToken(input.token);

    const token = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, organizationId: true, expiresAt: true, usedAt: true },
    });
    if (!token || token.usedAt || token.expiresAt <= now) {
      throw new BadRequestException('Invalid or expired password reset token');
    }
    const resetUser = await this.prisma.user.findUnique({
      where: { id: token.userId },
      select: { id: true, organizationId: true, email: true, firstName: true, lastName: true, middleName: true, passwordHash: true },
    });
    if (!resetUser) throw new BadRequestException('Invalid or expired password reset token');
    // A refused password does not use up the link.
    await this.assertPasswordAllowed(resetUser, input.password);
    const passwordHash = await hashPassword(input.password);

    await this.prisma.$transaction(async (transaction) => {
      const consumed = await transaction.passwordResetToken.updateMany({
        where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw new BadRequestException('Invalid or expired password reset token');

      await rememberReplacedPassword(transaction, resetUser, resetUser.passwordHash);
      await transaction.user.update({ where: { id: token.userId }, data: { passwordHash, passwordChangedAt: new Date(), mustChangePassword: false, temporaryPasswordExpiresAt: null, temporaryPasswordUsedAt: null, loginLockedUntil: null } });
      await transaction.loginAttempt.deleteMany({ where: { userId: token.userId } });
      await transaction.session.updateMany({
        where: { userId: token.userId, organizationId: token.organizationId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    return logoutAccepted;
  }

  /** Throws a 400 listing every rule the password breaks; used wherever a user's own password is set. */
  async assertPasswordAllowed(
    user: { id: string; organizationId: string; email: string; firstName: string; lastName: string; middleName: string | null; passwordHash: string },
    password: string,
    options: { checkReuse?: boolean } = {},
  ) {
    const policy = await loadPasswordPolicy(this.prisma, user.organizationId);
    assertPasswordPolicy(password, policy, user);
    if (options.checkReuse !== false && await isPasswordReused(this.prisma, user, password, policy.historyCount)) {
      throw passwordPolicyError(['reused'], policy);
    }
  }

  /**
   * PR 488: the signed-in user changes their own password. The current one must be right (401 otherwise, so a stolen
   * session alone cannot do it), the new one follows the organization policy, every other session of the user ends
   * and the current one stays. The audit entry and the "password changed" mail carry no password.
   */
  async changePassword(accessToken: string, input: ChangePasswordInput) {
    let claims: JwtClaims;
    try {
      claims = await verifyJwt(accessToken);
      if ((await this.sessions.validateSession(claims.jti)).viaBadge) throw new ForbiddenException(kioskRestrictedBody());
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new UnauthorizedException('Invalid token');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: claims.sub, organizationId: claims.organizationId, status: 'active', deletedAt: null },
      select: { id: true, organizationId: true, email: true, firstName: true, lastName: true, middleName: true, locale: true, passwordHash: true },
    });
    if (!user) throw new UnauthorizedException('Invalid token');
    if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException({ error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'The current password is incorrect' } });
    }
    await this.assertPasswordAllowed(user, input.newPassword);
    const passwordHash = await hashPassword(input.newPassword);
    const now = new Date();

    await this.prisma.$transaction(async (transaction) => {
      await rememberReplacedPassword(transaction, user, user.passwordHash);
      await transaction.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: new Date(), mustChangePassword: false, temporaryPasswordExpiresAt: null, temporaryPasswordUsedAt: null } });
      await transaction.session.updateMany({
        where: { userId: user.id, organizationId: user.organizationId, revokedAt: null, jti: { not: claims.jti } },
        data: { revokedAt: now },
      });
      await transaction.auditLog.create({
        data: {
          organizationId: user.organizationId,
          actorId: user.id,
          action: 'user.password_changed',
          targetType: 'user',
          targetId: user.id,
          summary: 'The user changed their own password',
        },
      });
    });

    if (isMailConfigured()) {
      await sendMail({ to: user.email, ...buildPasswordChangedMail(user.locale, { firstName: user.firstName, at: now }, await loadCustomTexts(this.prisma, user.organizationId)) }).catch(() => {
        // Never log the error text or the address: provider errors can embed them.
        this.logger.warn('Password changed notification failed');
      });
    }
    return logoutAccepted;
  }

  async assertOwnPassword(userId: string, password: string) {
    const record = await this.prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
    if (!record || !(await verifyPassword(password, record.passwordHash))) throw new BadRequestException(codedError('BAD_REQUEST', 'PASSWORD_WRONG', 'The password is not right'));
  }
}
