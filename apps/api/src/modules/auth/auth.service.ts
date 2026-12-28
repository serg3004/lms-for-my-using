import type { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';

import { helperPrefsSchema } from '@lms/shared/helper';
import { PrismaService } from '../../database/prisma.service.js';
import { type CurrentUser, type ChangePasswordInput, type EmployeeLoginInput, type IdentityActivationInput, type InvitationAcceptInput, type LoginInput, type PasswordResetConfirmInput, type PasswordResetRequestInput, type UpdatePreferencesInput, type UserRole } from './auth.schemas.js';
import { type JwtClaims, signJwt, verifyJwt } from './auth.tokens.js';
import { createRefreshToken } from './auth.refresh-tokens.js';
import { refreshTokenLifetimeMs } from './auth.lifecycle.js';
import { ensureIdentityUser } from './account-switch.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { loadCustomTexts } from '../../common/custom-texts.js';
import { googleEmail } from './google-login.js';
import type { GoogleLoginInput } from './auth.schemas.js';
import { buildPasswordChangedMail } from './password-changed-mail.js';
import { buildInvitationMail, createInvitationToken, hashInvitationToken, invitationLifetimeDays, invitationLifetimeMs, announceJoined } from './user-invitation.js';
import { currentTime } from '../../common/clock.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import type { ClientContext } from '../../common/device-info.js';
import { loginProtection } from '../../common/observability/metrics.js';
import { loadQrLoginPolicy } from '../../common/qr-login.js';
import { badgeSessionMaxHours, loadBadgePolicy } from '../../common/badge.js';
import { assertPasswordPolicy, passwordPolicyError } from '../../common/password-policy.js';
import { generateTemporaryPassword, temporaryPasswordLifetimeMs } from '../../common/temporary-password.js';
import { isPasswordReused, loadPasswordPolicy, rememberReplacedPassword } from './password-policy.js';
import { loadSecurityPolicy } from '../../common/security-policy.js';
import { codedError } from '../../common/coded-error.js';
import { ipAllowed } from '../../common/ip-allowlist.js';
import { LoginJournal } from './login-journal.js';
import { TwoFactor } from './two-factor-login.js';
import { signChallenge, verifyChallenge } from './two-factor.js';
import { LoginLockout } from './login-lockout.js';
import { Badges } from './badge.js';
import { kioskRestrictedBody } from './kiosk-routes.js';
import { QrLogin } from './qr-login.js';
import { EMPLOYEE_NUMBER_KEY, findUserIdByEmployeeNumber, fullNameMatches, namesMatch } from './employee-identity.js';
import { ViewAs } from './view-as.js';
import { createPasswordResetToken, hashPasswordResetToken, PasswordResetDelivery, passwordResetLifetimeMs } from './password-reset.js';

type ActivationQr = NonNullable<IdentityActivationInput['qr']>;
const invalidActivationQr = () => new BadRequestException({ error: { code: 'BAD_REQUEST', message: 'Invalid activation QR', details: [{ code: 'ACTIVATION_QR_INVALID', message: 'Invalid activation QR' }] } });

const currentUserSelect = {
  id: true,
  organizationId: true,
  email: true,
  firstName: true,
  lastName: true,
  middleName: true,
  position: true,
  shift: true,
  phone: true,
  status: true,
  locale: true,
  timezone: true,
  mustChangePassword: true,
  uiPrefs: true,
  avatarColor: true,
} as const;

const loginUserSelect = {
  ...currentUserSelect,
  passwordHash: true,
  temporaryPasswordExpiresAt: true,
  temporaryPasswordUsedAt: true,
  loginLockedUntil: true,
  passwordChangedAt: true,
  createdAt: true,
} as const;

const invitationResendIntervalMs = 60_000;
const invitationOrder = [{ createdAt: 'desc' }, { sendCount: 'desc' }, { id: 'desc' }] satisfies Prisma.UserInvitationOrderByWithRelationInput[];

type SessionResult = { accessToken: string; refreshToken: string; tokenType: string; user: CurrentUser };
export type TwoFactorChallenge = { twoFactor: 'verify' | 'setup'; challengeToken: string };

type LoginUserRecord = Prisma.UserGetPayload<{ select: typeof loginUserSelect }>;

type InvitationUser = { id: string; organizationId: string; email: string; firstName: string; locale: string };

async function lockInvitationUser(tx: Prisma.TransactionClient, userId: string, organizationId: string) {
  // Activation and invitation changes must acquire the user row before changing any links.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
}

const logoutAccepted = {
  accepted: true,
} as const;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CurrentUserRecord = Omit<CurrentUser, 'roles' | 'helper'> & { uiPrefs?: unknown };

/** The fields of a signed-in person, without what only the sign-in itself needs. */
function signedInRecord(user: LoginUserRecord, mustChangePassword: boolean): CurrentUserRecord {
  return {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    middleName: user.middleName,
    position: user.position,
    shift: user.shift,
    phone: user.phone,
    status: user.status,
    locale: user.locale,
    timezone: user.timezone,
    avatarColor: user.avatarColor,
    mustChangePassword,
  };
}

function invalidCredentialsException() {
  return new UnauthorizedException({
    error: {
      code: 'AUTH_INVALID_CREDENTIALS',
      message: 'Invalid credentials',
    },
  });
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  private readonly lockout: LoginLockout;
  private readonly journal: LoginJournal;
  private readonly qr: QrLogin;
  private readonly badges: Badges;
  private readonly twoFactor: TwoFactor;
  private readonly viewAs: ViewAs;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly passwordResetDelivery?: PasswordResetDelivery,
  ) {
    this.lockout = new LoginLockout(prisma);
    this.journal = new LoginJournal(prisma);
    this.qr = new QrLogin(prisma);
    this.badges = new Badges(prisma);
    this.twoFactor = new TwoFactor(prisma);
    this.viewAs = new ViewAs(prisma, async (id, organizationId) => {
      const record = await prisma.user.findFirst({ where: { id, organizationId, deletedAt: null, status: { not: 'archived' } }, select: currentUserSelect });
      return record ? this.withRoles(record) : null;
    });
  }

  async findActiveUserByLoginIdentity(input: Pick<LoginInput, 'organizationId' | 'email'>) {
    const organizationId = await this.resolveLoginOrganizationId(input.organizationId);

    const user = await this.prisma.user.findFirst({
      where: {
        organizationId,
        email: input.email,
        status: 'active',
        deletedAt: null,
      },
      select: currentUserSelect,
    });

    if (!user) {
      throw invalidCredentialsException();
    }

    return this.withRoles(user);
  }

  async findActiveUserByCurrentUserClaims(input: Pick<JwtClaims, 'sub' | 'organizationId' | 'email'>) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: input.sub,
        organizationId: input.organizationId,
        email: input.email,
        status: 'active',
        deletedAt: null,
        organization: { status: { not: 'archived' } },
      },
      select: currentUserSelect,
    });

    if (!user) {
      throw invalidCredentialsException();
    }

    return this.withRoles(user);
  }

  async validateLogin(input: LoginInput, context?: ClientContext) {
    const organizationId = await this.resolveLoginOrganizationId(input.organizationId);
    await this.assertIpAllowed(organizationId, context);

    const user = await this.prisma.user.findFirst({
      where: {
        organizationId,
        email: input.email,
        status: 'active',
        deletedAt: null,
        organization: { status: { not: 'archived' } },
      },
      select: loginUserSelect,
    });

    if (!user) {
      throw invalidCredentialsException();
    }

    return this.checkLoginPassword(user, input.password, context);
  }

  /**
   * PR 501: sign-in by organization, employee number, last name and password. The number and the name are not secrets, so
   * they only select the account; the password decides. An unknown number, a wrong name, a wrong password, a lock and a spent
   * temporary password all answer the same way.
   */
  async validateEmployeeLogin(input: EmployeeLoginInput, context?: ClientContext) {
    const organizationId = await this.resolveLoginOrganizationId(input.organizationId);
    await this.assertIpAllowed(organizationId, context);
    const userId = await findUserIdByEmployeeNumber(this.prisma, organizationId, input.employeeNumber);
    const user = userId && await this.prisma.user.findFirst({
      where: { id: userId, organizationId, status: 'active', deletedAt: null },
      select: loginUserSelect,
    });
    if (!user) throw invalidCredentialsException();
    return this.checkLoginPassword(user, input.password, context, input.lastName);
  }

  private async checkLoginPassword(user: LoginUserRecord, password: string, context?: ClientContext, lastName?: string) {
    // PR 493: a locked account answers exactly like a wrong password, even for the right one, and does not count further.
    if (this.lockout.isLocked(user)) {
      loginProtection.inc({ event: 'blocked' });
      await this.journal.record(user, 'blocked', context);
      throw invalidCredentialsException();
    }

    // The password is always checked, so a wrong last name takes as long as a wrong password.
    const passwordValid = await verifyPassword(password, user.passwordHash);
    const isPasswordValid = passwordValid && (lastName === undefined || fullNameMatches(user, lastName));

    if (!isPasswordValid) {
      const locked = await this.lockout.registerFailure(user);
      await this.journal.record(user, locked ? 'locked' : 'failed', context);
      throw invalidCredentialsException();
    }
    await this.lockout.clear(user.id);

    // PR 489: a temporary password works once and only within its term; a second try looks like a wrong password.
    if (user.mustChangePassword && user.temporaryPasswordExpiresAt) {
      if (user.temporaryPasswordUsedAt || user.temporaryPasswordExpiresAt.getTime() <= Date.now()) throw invalidCredentialsException();
      await this.prisma.user.update({ where: { id: user.id }, data: { temporaryPasswordUsedAt: new Date() } });
    }

    // Stage 27.19: a password older than the term of the policy has to be changed; the person gets the forced-change screen.
    const mustChangePassword = user.mustChangePassword || (await this.passwordExpired(user));
    if (mustChangePassword && !user.mustChangePassword) await this.prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: true } });

    return this.withRoles(signedInRecord(user, mustChangePassword));
  }

  private async passwordExpired(user: Pick<LoginUserRecord, 'organizationId' | 'passwordChangedAt' | 'createdAt'>) {
    const { maxAgeDays } = await loadPasswordPolicy(this.prisma, user.organizationId);
    if (!maxAgeDays) return false;
    const since = (user.passwordChangedAt ?? user.createdAt).getTime();
    return Date.now() - since > maxAgeDays * 24 * 60 * 60 * 1000;
  }

  /** Stage 28.10: how many days the password of the signed-in person still lasts; null when the organization sets no term. */
  async passwordExpiry(accessToken: string) {
    const claims = await this.verifiedClaims(accessToken);
    const user = await this.prisma.user.findFirst({
      where: { id: claims.sub, organizationId: claims.organizationId, status: 'active', deletedAt: null },
      select: { organizationId: true, passwordChangedAt: true, createdAt: true },
    });
    const { maxAgeDays } = await loadPasswordPolicy(this.prisma, claims.organizationId);
    if (!user || !maxAgeDays) return { daysLeft: null };
    const until = (user.passwordChangedAt ?? user.createdAt).getTime() + maxAgeDays * 24 * 60 * 60 * 1000;
    return { daysLeft: Math.max(0, Math.ceil((until - Date.now()) / (24 * 60 * 60 * 1000))) };
  }

  /** Stage 27.19: an organization may let people sign in only from listed addresses; checked before the account is looked up. */
  private async assertIpAllowed(organizationId: string, context: ClientContext | undefined) {
    const { allowedIpRanges } = await loadSecurityPolicy(this.prisma, organizationId);
    if (ipAllowed(context?.ip, allowedIpRanges)) return;
    loginProtection.inc({ event: 'blocked' });
    throw new ForbiddenException(codedError('FORBIDDEN', 'AUTH_IP_NOT_ALLOWED', 'Sign-in from this address is not allowed'));
  }

  async requestPasswordReset(input: PasswordResetRequestInput) {
    // An unknown organization name must look exactly like an unknown email: the answer stays "accepted".
    const organizationId = await this.resolveLoginOrganizationId(input.organizationId).catch(() => null);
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
    const link = `${frontend}/invitation?token=${token}`;
    let delivered = false;
    if (mail && isMailConfigured()) {
      try {
        const organization = await this.prisma.organization.findUnique({ where: { id: user.organizationId }, select: { name: true } });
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

  private async findLockedInvitationUser(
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
    await this.assertPasswordAllowed(invitedUser, input.password, { checkReuse: false });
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

  async changePersonalActivationQr(userId: string, organizationId: string, actorId: string, scope: Prisma.UserWhereInput, issue: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await this.findLockedInvitationUser(tx, userId, organizationId, scope);
      const now = new Date();
      const revoked = await tx.userInvitation.updateMany({
        where: { userId, organizationId, activationQr: true, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      if (!issue) {
        if (revoked.count) await this.recordActivationQr(tx, organizationId, actorId, 'user', userId, 'revoked');
        return null;
      }
      const employeeNumber = await tx.userFieldValue.findFirst({
        where: { userId, organizationId, field: { key: EMPLOYEE_NUMBER_KEY, archivedAt: null } },
        select: { value: true, normalizedValue: true },
      });
      if (!employeeNumber?.normalizedValue) throw new ConflictException('Employee number is required');
      const { token, hash } = createInvitationToken();
      const expiresAt = new Date(now.getTime() + invitationLifetimeMs);
      await tx.userInvitation.create({
        data: { userId, organizationId, tokenHash: hash, activationQr: true, expiresAt, createdById: actorId },
      });
      await this.recordActivationQr(tx, organizationId, actorId, 'user', userId, 'issued');
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId }, select: { firstName: true, lastName: true, middleName: true },
      });
      return { token, expiresAt, employeeNumber: employeeNumber.value, ...user };
    });
  }

  async getSharedActivationQr(organizationId: string, departmentId?: string) {
    const target = departmentId
      ? await this.prisma.department.findFirst({
          where: { id: departmentId, organizationId, status: 'active' }, select: { activationQrCode: true },
        })
      : await this.prisma.organization.findUnique({
          where: { id: organizationId }, select: { activationQrCode: true },
        });
    if (!target) throw new NotFoundException('Activation QR scope not found');
    return { token: target.activationQrCode };
  }

  async rotateSharedActivationQr(organizationId: string, actorId: string, departmentId?: string) {
    const { token } = createInvitationToken();
    return this.prisma.$transaction(async (tx) => {
      if (departmentId) {
        const changed = await tx.department.updateMany({
          where: { id: departmentId, organizationId, status: 'active' }, data: { activationQrCode: token },
        });
        if (!changed.count) throw new NotFoundException('Department not found');
      } else {
        await tx.organization.update({ where: { id: organizationId }, data: { activationQrCode: token } });
      }
      await this.recordActivationQr(tx, organizationId, actorId, departmentId ? 'department' : 'organization', departmentId ?? organizationId, 'issued');
      return { token };
    });
  }

  private recordActivationQr(tx: Prisma.TransactionClient, organizationId: string, actorId: string | null, targetType: string, targetId: string, event: 'issued' | 'revoked' | 'scanned' | 'activated') {
    return tx.auditLog.create({
      data: { organizationId, actorId, action: `activation_qr.${event}`, targetType, targetId, summary: `Activation QR ${event}` },
    });
  }

  private async resolveActivationQr(qr: ActivationQr) {
    if (qr.kind === 'personal') {
      const invitation = await this.prisma.userInvitation.findUnique({
        where: { tokenHash: hashInvitationToken(qr.token), activationQr: true },
        select: {
          id: true, organizationId: true, userId: true, expiresAt: true, revokedAt: true, usedAt: true,
          user: { select: { status: true, deletedAt: true, organizationId: true } },
        },
      });
      if (!invitation || invitation.usedAt || invitation.revokedAt || invitation.user.deletedAt
        || invitation.user.status !== 'invited' || invitation.user.organizationId !== invitation.organizationId) throw invalidActivationQr();
      if (invitation.expiresAt <= new Date()) throw new BadRequestException({ error: { code: 'BAD_REQUEST', message: 'Activation QR expired', details: [{ code: 'ACTIVATION_QR_EXPIRED', message: 'Activation QR expired' }] } });
      return { organizationId: invitation.organizationId, userId: invitation.userId, invitationId: invitation.id, departmentId: null };
    }
    const organization = await this.prisma.organization.findUnique({
      where: { activationQrCode: qr.token, status: 'active', deletedAt: null }, select: { id: true },
    });
    if (organization) return { organizationId: organization.id, departmentId: null };
    const department = await this.prisma.department.findUnique({
      where: { activationQrCode: qr.token, status: 'active', organization: { status: 'active', deletedAt: null } },
      select: { id: true, organizationId: true },
    });
    if (!department) throw invalidActivationQr();
    return { organizationId: department.organizationId, departmentId: department.id };
  }

  async inspectActivationQr(qr: ActivationQr) {
    const context = await this.resolveActivationQr(qr);
    const organization = await this.prisma.organization.findUnique({
      where: { id: context.organizationId, status: 'active', deletedAt: null }, select: { id: true, name: true },
    });
    if (!organization) throw invalidActivationQr();
    const targetType = context.userId ? 'user' : context.departmentId ? 'department' : 'organization';
    await this.recordActivationQr(this.prisma, organization.id, null, targetType, context.userId ?? context.departmentId ?? organization.id, 'scanned');
    return { organizationId: organization.id, organizationName: organization.name };
  }

  /**
   * PR 501: public activation for a person without a mailbox. Organization, employee number and the full name must match the
   * card of an `invited` user the administrator allowed to activate this way. Whatever is wrong (organization, number, name,
   * status, no permission, a number shared by several people) the answer is the same "data not found", so nothing here tells an
   * outsider whether a person exists. The password follows the organization policy; the audit entry carries no password.
   */
  async activateByIdentity(input: IdentityActivationInput) {
    const notFound = () => new BadRequestException('Data not found');
    const qr = input.qr ? await this.resolveActivationQr(input.qr) : undefined;
    const organizationId = await this.resolveLoginOrganizationId(input.organizationId).catch(() => null);
    const userId = organizationId && await findUserIdByEmployeeNumber(this.prisma, organizationId, input.employeeNumber);
    if (!organizationId || !userId || (qr && (qr.organizationId !== organizationId || (qr.userId && qr.userId !== userId)))) throw notFound();
    const eligible = {
      id: userId, organizationId, status: 'invited' as const, deletedAt: null,
      ...(!qr?.invitationId ? { identityActivation: true } : {}),
      ...(qr ? { organization: { status: 'active' as const, deletedAt: null } } : {}),
    };
    const user = await this.prisma.user.findFirst({
      where: eligible,
      select: { id: true, organizationId: true, email: true, firstName: true, lastName: true, middleName: true, passwordHash: true },
    });
    if (!user || !namesMatch(user, input, true)) throw notFound();
    await this.assertPasswordAllowed(user, input.password, { checkReuse: false });
    const passwordHash = await hashPassword(input.password);

    await this.prisma.$transaction(async (transaction) => {
      await lockInvitationUser(transaction, user.id, organizationId);
      if (qr?.invitationId) {
        const now = new Date();
        const consumed = await transaction.userInvitation.updateMany({
          where: { id: qr.invitationId, usedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { usedAt: now },
        });
        if (!consumed.count) throw invalidActivationQr();
      } else if (input.qr && qr) {
        const code = input.qr.token;
        const rows = qr.departmentId
          ? await transaction.$queryRaw<Array<{ id: string }>>`SELECT id FROM departments WHERE id = ${qr.departmentId}::uuid AND status = 'active' AND activation_qr_code = ${code} FOR SHARE`
          : await transaction.$queryRaw<Array<{ id: string }>>`SELECT id FROM organizations WHERE id = ${organizationId}::uuid AND status = 'active' AND activation_qr_code = ${code} FOR SHARE`;
        if (!rows.length) throw invalidActivationQr();
      }
      // Only one activation wins; the state is checked again under the row lock.
      const changed = await transaction.user.updateMany({
        where: eligible,
        data: { passwordHash, passwordChangedAt: new Date(), status: 'active', identityActivation: false, mustChangePassword: false, temporaryPasswordExpiresAt: null, temporaryPasswordUsedAt: null },
      });
      if (changed.count !== 1) throw notFound();
      if (qr) {
        await transaction.userInvitation.updateMany({
          where: { userId, organizationId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() },
        });
        await this.recordActivationQr(transaction, organizationId, user.id, 'user', user.id, 'activated');
        return;
      }
      await transaction.auditLog.create({
        data: {
          organizationId, actorId: user.id, action: 'user.identity_activated', targetType: 'user', targetId: user.id,
          summary: 'The person confirmed their employee number and name and set a password',
        },
      });
    });
    return announceJoined(this.prisma, this.logger, user, logoutAccepted);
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
  private async assertPasswordAllowed(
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
      if ((await this.validateSession(claims.jti)).viaBadge) throw new ForbiddenException(kioskRestrictedBody());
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

  async logout(accessToken: string) {
    try {
      const claims = await verifyJwt(accessToken);
      await this.prisma.session.updateMany({
        where: { jti: claims.jti, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {
      // invalid token or session already revoked — logout is still accepted
    }
    return logoutAccepted;
  }

  /**
   * With the second step on, a right password opens no session yet: the answer is a short-lived challenge, and the session
   * starts only after a right code (or, for the first time, after the app has been enrolled).
   */
  async login(input: LoginInput | EmployeeLoginInput, context?: ClientContext): Promise<SessionResult | TwoFactorChallenge> {
    const user = 'employeeNumber' in input ? await this.validateEmployeeLogin(input, context) : await this.validateLogin(input, context);
    const step = await this.twoFactor.next(user, user.roles);
    if (step) return { twoFactor: step, challengeToken: await signChallenge(user.id, user.organizationId, step) };
    return this.openSession(user, context);
  }

  /** Stage 28.10: the client ID for the «Sign in with Google» button of an organization; an unknown organization has none. */
  async googleClient(organization: string) {
    const organizationId = await this.resolveLoginOrganizationId(organization).catch(() => null);
    const row = organizationId ? await this.prisma.organization.findFirst({ where: { id: organizationId, status: { not: 'archived' } }, select: { googleClientId: true } }) : null;
    return { clientId: row?.googleClientId ?? null };
  }

  async googleSettings(organizationId: string) {
    const row = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { googleClientId: true } });
    return { clientId: row.googleClientId ?? '' };
  }

  async saveGoogleSettings(organizationId: string, actorId: string, clientId: string) {
    await this.prisma.organization.update({ where: { id: organizationId }, data: { googleClientId: clientId || null } });
    await this.prisma.auditLog.create({ data: { organizationId, actorId, action: 'organization.google_login_updated', targetType: 'organization', targetId: organizationId, summary: clientId ? 'Turned on sign-in with Google' : 'Turned off sign-in with Google' } });
    return { clientId };
  }

  /**
   * Stage 28.10: sign-in with the Google account whose confirmed address is the person's address here. It passes the same
   * gates as a password: the address list, the lock and the second step. A password that has to be changed is changed first.
   */
  async googleLogin(input: GoogleLoginInput, context?: ClientContext): Promise<SessionResult | TwoFactorChallenge> {
    const organizationId = await this.resolveLoginOrganizationId(input.organizationId);
    await this.assertIpAllowed(organizationId, context);
    const { clientId } = await this.googleClient(organizationId);
    const email = clientId ? await googleEmail(input.idToken, clientId, input.nonce) : null;
    const found = email ? await this.prisma.user.findFirst({
      where: { organizationId, email: { equals: email, mode: 'insensitive' }, status: 'active', deletedAt: null, organization: { status: { not: 'archived' } } },
      select: loginUserSelect,
    }) : null;
    if (!found) throw invalidCredentialsException();
    if (this.lockout.isLocked(found)) {
      await this.journal.record(found, 'blocked', context);
      throw invalidCredentialsException();
    }
    if (found.mustChangePassword || (await this.passwordExpired(found))) {
      throw new ForbiddenException(codedError('FORBIDDEN', 'AUTH_PASSWORD_FIRST', 'Sign in with the password and change it first'));
    }
    const user = await this.withRoles(signedInRecord(found, false));
    const step = await this.twoFactor.next(user, user.roles);
    if (step) return { twoFactor: step, challengeToken: await signChallenge(user.id, user.organizationId, step) };
    return this.openSession(user, context);
  }

  /**
   * Stage 27.21: the account owner moves into another space of the account. The answer is a new session of their own row in that space
   * (created on the first visit); the previous session stays valid, so another tab keeps working. Only the owner, never a view-only or kiosk session.
   */
  async switchOrganization(actor: CurrentUser, organizationId: string, context: ClientContext | undefined) {
    if (actor.viewAs || actor.kiosk || actor.inspector) throw new ForbiddenException('This session cannot switch spaces');
    const identity = await this.prisma.accountIdentity.findFirst({ where: { isOwner: true, users: { some: { id: actor.id, organizationId: actor.organizationId } } }, select: { id: true, accountId: true } });
    if (!identity) throw new ForbiddenException('Only the account owner can switch spaces');
    const target = await this.prisma.organization.findFirst({ where: { id: organizationId, accountId: identity.accountId, status: 'active', deletedAt: null }, select: { id: true, name: true } });
    if (!target) throw new NotFoundException('Space not found');
    await this.assertIpAllowed(target.id, context); // The list of the space being entered applies, as at a password sign-in there.
    const person = await ensureIdentityUser(this.prisma, identity.id, target.id);
    const record = await this.prisma.user.findFirst({ where: { id: person.id, organizationId: target.id, status: 'active', deletedAt: null }, select: currentUserSelect });
    if (!record) throw invalidCredentialsException();
    const user = await this.withRoles(record);
    const session = await this.startSession(user, context);
    await this.prisma.auditLog.create({ data: { organizationId: target.id, actorId: user.id, action: 'account.space_switched', targetType: 'organization', targetId: target.id, summary: `${user.email} (account owner) entered the space ${target.name}` } });
    return session;
  }

  private async openSession(user: CurrentUser, context: ClientContext | undefined) {
    const session = await this.startSession(user, context);
    await this.journal.record(user, 'success', context);
    return session;
  }

  /** The person of a challenge: still active, not locked, still in the organization. A bad or old challenge looks like wrong credentials. */
  private async challengePerson(challengeToken: string, mode: 'verify' | 'setup') {
    let challenge: Awaited<ReturnType<typeof verifyChallenge>>;
    try {
      challenge = await verifyChallenge(challengeToken);
    } catch {
      throw invalidCredentialsException();
    }
    if (challenge.mode !== mode) throw invalidCredentialsException();
    const user = await this.prisma.user.findFirst({
      where: { id: challenge.userId, organizationId: challenge.organizationId, status: 'active', deletedAt: null },
      select: { ...currentUserSelect, loginLockedUntil: true },
    });
    if (!user || this.lockout.isLocked(user)) throw invalidCredentialsException();
    return user;
  }

  /** Counts a wrong code like a wrong password, so the code cannot be guessed. */
  private async twoFactorFailed(user: { id: string; organizationId: string; email: string; firstName: string; locale: string; loginLockedUntil: Date | null }, context: ClientContext | undefined): Promise<never> {
    const locked = await this.lockout.registerFailure(user);
    await this.journal.record(user, locked ? 'locked' : 'two_factor_failed', context);
    throw invalidCredentialsException();
  }

  async loginWithCode(challengeToken: string, code: string, context?: ClientContext) {
    const record = await this.challengePerson(challengeToken, 'verify');
    if (!(await this.twoFactor.verifyCode(record, code))) return this.twoFactorFailed(record, context);
    await this.lockout.clear(record.id);
    return this.openSession(await this.withRoles(record), context);
  }

  /** The first sign-in of a person whose role requires the second step: the secret and the address for the QR code. */
  async twoFactorSetupStart(challengeToken: string) {
    const record = await this.challengePerson(challengeToken, 'setup');
    return this.twoFactor.beginSetup(record, record.email);
  }

  async twoFactorSetupFinish(challengeToken: string, code: string, context?: ClientContext) {
    const record = await this.challengePerson(challengeToken, 'setup');
    const recoveryCodes = await this.twoFactor.confirmSetup(record, code);
    if (!recoveryCodes) return this.twoFactorFailed(record, context);
    await this.lockout.clear(record.id);
    return { ...(await this.openSession(await this.withRoles(record), context)), recoveryCodes };
  }

  /** The profile: state of the second step of the signed-in person. */
  async twoFactorStatus(accessToken: string) {
    const { user } = await this.twoFactorSelf(accessToken);
    return this.twoFactor.status(user, user.roles);
  }

  async twoFactorEnrollStart(accessToken: string) {
    const { user } = await this.twoFactorSelf(accessToken);
    return this.twoFactor.beginSetup(user, user.email);
  }

  async twoFactorEnrollFinish(accessToken: string, code: string) {
    const { user } = await this.twoFactorSelf(accessToken);
    const recoveryCodes = await this.twoFactor.confirmSetup(user, code);
    if (!recoveryCodes) throw new BadRequestException(codedError('BAD_REQUEST', 'TWO_FACTOR_CODE_INVALID', 'The code is not right'));
    return { recoveryCodes };
  }

  /** Turning it off or asking for new recovery codes needs the password again. */
  async twoFactorDisable(accessToken: string, password: string) {
    const { user } = await this.twoFactorSelf(accessToken);
    await this.assertOwnPassword(user.id, password);
    await this.twoFactor.disable(user, user.roles);
    return { enabled: false };
  }

  async twoFactorNewRecoveryCodes(accessToken: string, password: string) {
    const { user } = await this.twoFactorSelf(accessToken);
    await this.assertOwnPassword(user.id, password);
    return { recoveryCodes: await this.twoFactor.regenerateRecoveryCodes(user) };
  }

  /** An administrator removes the app of a person who lost the phone. */
  resetTwoFactor(person: { id: string; organizationId: string }, actorId: string) {
    return this.twoFactor.reset(person, actorId);
  }

  private async twoFactorSelf(accessToken: string) {
    const claims = await this.verifiedClaims(accessToken);
    const user = await this.findActiveUserByCurrentUserClaims({ sub: claims.sub, organizationId: claims.organizationId, email: claims.email });
    return { user: await this.withRoles(user) };
  }

  private async assertOwnPassword(userId: string, password: string) {
    const record = await this.prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
    if (!record || !(await verifyPassword(password, record.passwordHash))) throw new BadRequestException(codedError('BAD_REQUEST', 'PASSWORD_WRONG', 'The password is not right'));
  }

  /** Opens a session for a person who has proved who they are. A session by QR is short and is never extended past its term. */
  private async startSession(user: CurrentUser, context: ClientContext | undefined, qr?: { hours: number }, badge?: { idleMinutes: number }) {
    const { token, jti, expiresAt } = await signJwt({
      sub: user.id,
      organizationId: user.organizationId,
      email: user.email,
    });
    const refresh = createRefreshToken();
    const refreshExpiresAt = badge
      ? new Date(Date.now() + badge.idleMinutes * 60_000)
      : qr ? new Date(Date.now() + qr.hours * 60 * 60 * 1000) : new Date(Date.now() + refreshTokenLifetimeMs);

    await this.prisma.session.create({
      data: {
        jti,
        userId: user.id,
        organizationId: user.organizationId,
        expiresAt,
        refreshTokenHash: refresh.hash,
        refreshExpiresAt,
        ...(qr ? { viaQr: true, maxExpiresAt: refreshExpiresAt } : {}),
        ...(badge ? { viaBadge: true, maxExpiresAt: new Date(Date.now() + badgeSessionMaxHours * 60 * 60 * 1000) } : {}),
        ...this.journal.device(context),
      },
    });
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: currentTime() } }); // PR 498: tells "never signed in" (restoring an archived account depends on it).

    return {
      accessToken: token,
      refreshToken: refresh.token,
      tokenType: 'Bearer',
      user,
    };
  }

  /** PR 505: a device without a password asks for a sign-in and shows the code as a QR. */
  qrStart(context?: ClientContext) {
    return this.qr.start(context);
  }

  /** PR 505: the device asks whether the phone decided; on a confirmation it gets its own session. */
  async qrStatus(pollToken: string, context?: ClientContext) {
    const result = await this.qr.claim(pollToken, (person) => this.qr.mayUse(person));
    if (result.status !== 'approved') return result;
    const record = await this.prisma.user.findFirst({ where: { id: result.userId, status: 'active', deletedAt: null }, select: { ...currentUserSelect, locale: true } });
    if (!record) return { status: 'denied' as const };
    await this.assertIpAllowed(record.organizationId, context);
    const user = await this.withRoles(record);
    const policy = await loadQrLoginPolicy(this.prisma, user.organizationId);
    const session = await this.startSession(user, context, { hours: policy.sessionHours });
    await this.journal.record(user, 'qr', context);
    await this.qr.notify(record, result.device);
    return { status: 'approved' as const, ...session };
  }

  async qrInspect(accessToken: string, code: string) {
    await this.verifiedClaims(accessToken);
    return this.qr.inspect(code);
  }

  /** PR 505: only a person who is signed in with a password can confirm; a session got by QR cannot confirm another. */
  async qrDecide(accessToken: string, code: string, decision: 'approved' | 'denied') {
    const claims = await this.verifiedClaims(accessToken);
    const session = await this.prisma.session.findUnique({ where: { jti: claims.jti }, select: { viaQr: true } });
    if (decision === 'approved' && session?.viaQr) throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Sign-in by QR is not available', details: [{ code: 'QR_LOGIN_NOT_ALLOWED', message: 'Sign-in by QR is not available' }] } });
    const person = await this.prisma.user.findFirst({
      where: { id: claims.sub, organizationId: claims.organizationId, status: 'active', deletedAt: null },
      select: { id: true, organizationId: true, status: true, mustChangePassword: true, loginLockedUntil: true },
    });
    if (!person) throw new UnauthorizedException('Invalid token');
    return this.qr.decide(person, code, decision);
  }

  /**
   * PR 506: one scan of a badge, with the PIN when the organization asks for it. The answer is "a PIN is needed", a kiosk
   * session, or the same refusal for every wrong thing. The session reaches only assigned work (see `kiosk-routes.ts`).
   */
  async badgeLogin(token: string, pin: string | undefined, context?: ClientContext) {
    const result = await this.badges.login(token, pin, {
      record: async (person, outcome) => { await this.journal.record(person, outcome, context); },
      // Before the PIN is compared: from a foreign address the answer must not tell whether the PIN was right.
      allow: (organizationId) => this.assertIpAllowed(organizationId, context),
    });
    if (result.status === 'pinRequired') return result;
    const record = await this.prisma.user.findFirst({ where: { id: result.userId, status: 'active', deletedAt: null }, select: currentUserSelect });
    if (!record) throw new UnauthorizedException({ error: { code: 'BADGE_INVALID', message: 'The badge or the PIN is not valid' } });
    const user = await this.withRoles(record);
    const policy = await loadBadgePolicy(this.prisma, user.organizationId);
    const session = await this.startSession(user, context, undefined, { idleMinutes: policy.idleMinutes });
    await this.journal.record(user, 'badge', context);
    return { status: 'ok' as const, ...session, user: { ...session.user, kiosk: true } };
  }

  /** The employee's own badge: the state, a lost report, a new PIN. A kiosk session can do none of it. */
  async ownBadgeState(accessToken: string) {
    const claims = await this.verifiedClaims(accessToken);
    return this.badges.ownState(claims.sub, claims.organizationId);
  }

  async reportOwnBadgeLost(accessToken: string) {
    const claims = await this.verifiedClaims(accessToken);
    return this.badges.markLost(claims.sub, claims.organizationId);
  }

  async changeOwnBadgePin(accessToken: string, pin: string) {
    const claims = await this.verifiedClaims(accessToken);
    return this.badges.changeOwnPin(claims.sub, claims.organizationId, pin);
  }

  issueBadge(userId: string, organizationId: string, actorId: string, scope?: Prisma.UserWhereInput) {
    return this.badges.issue(userId, organizationId, actorId, scope);
  }

  revokeBadge(userId: string, organizationId: string, actorId: string, scope?: Prisma.UserWhereInput) {
    return this.badges.revoke(userId, organizationId, actorId, scope);
  }

  resetBadgePin(userId: string, organizationId: string, actorId: string, scope?: Prisma.UserWhereInput) {
    return this.badges.resetPin(userId, organizationId, actorId, scope);
  }

  badgeStateFor(userId: string, organizationId: string, scope?: Prisma.UserWhereInput) {
    return this.badges.stateFor(userId, organizationId, scope);
  }

  /** PR 494: the signed-in person's own open sessions; the one that asks is marked as current. */
  async listOwnSessions(accessToken: string) {
    const claims = await this.verifiedClaims(accessToken);
    if (!(await loadSecurityPolicy(this.prisma, claims.organizationId)).showUserSessions) return [];
    const now = new Date();
    const sessions = await this.prisma.session.findMany({
      where: { userId: claims.sub, organizationId: claims.organizationId, revokedAt: null, OR: [{ refreshExpiresAt: { gt: now } }, { refreshExpiresAt: null, expiresAt: { gt: now } }] },
      select: { id: true, jti: true, deviceLabel: true, ipMasked: true, createdAt: true, lastActiveAt: true },
      orderBy: { lastActiveAt: 'desc' },
      take: 100,
    });
    return sessions.map(({ jti, ...session }) => ({ ...session, current: jti === claims.jti }));
  }

  /** PR 494: ends one of the person's other sessions; another person's session, or the current one, is "not found". */
  async revokeOwnSession(accessToken: string, sessionId: string) {
    const claims = await this.verifiedClaims(accessToken);
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, userId: claims.sub, organizationId: claims.organizationId, revokedAt: null, jti: { not: claims.jti } },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) throw new NotFoundException('Session not found');
    return { revoked: true };
  }

  /** A kiosk session (badge) has no access to the person's own account functions: sessions, PIN, password, QR approvals. */
  private async verifiedClaims(accessToken: string) {
    let claims: JwtClaims;
    let kiosk: boolean;
    try {
      claims = await verifyJwt(accessToken);
      kiosk = (await this.validateSession(claims.jti)).viaBadge;
    } catch {
      throw new UnauthorizedException('Invalid token');
    }
    if (kiosk) throw new ForbiddenException(kioskRestrictedBody());
    return claims;
  }

  async refreshSession(sessionId: string, userId: string, organizationId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, status: 'active', deletedAt: null },
      select: currentUserSelect,
    });

    if (!user) {
      throw invalidCredentialsException();
    }

    const { token, jti, expiresAt } = await signJwt({
      sub: user.id,
      organizationId: user.organizationId,
      email: user.email,
    });

    const newRefresh = createRefreshToken();
    // PR 505: a session by QR is never extended past its term.
    const current = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { id: true, organizationId: true, lastActiveAt: true, maxExpiresAt: true, viaBadge: true } });
    if (current) {
      try {
        await this.enforceIdleLimit(current);
      } catch {
        throw invalidCredentialsException();
      }
    }
    // PR 506: a kiosk session is renewed only for its idle time, and never past its own limit.
    const idleMinutes = current?.viaBadge ? (await loadBadgePolicy(this.prisma, organizationId)).idleMinutes : null;
    const wanted = new Date(Date.now() + (idleMinutes === null ? refreshTokenLifetimeMs : idleMinutes * 60_000));
    const refreshExpiresAt = current?.maxExpiresAt && current.maxExpiresAt < wanted ? current.maxExpiresAt : wanted;

    await this.prisma.session.update({
      where: { id: sessionId, userId, organizationId },
      data: { jti, expiresAt, refreshTokenHash: newRefresh.hash, refreshExpiresAt, lastActiveAt: new Date() },
    });

    return {
      accessToken: token,
      refreshToken: newRefresh.token,
      tokenType: 'Bearer',
      user: await this.withRoles(user),
    };
  }

  /** `viewAsToken`: the administrator's view-only token (header `x-view-as`); the answer is then the person it names. */
  async getCurrentUser(accessToken: string, viewAsToken?: string) {
    const real = await this.getSessionUser(accessToken);
    return viewAsToken ? this.viewAs.resolve(real, viewAsToken) : real;
  }

  async startViewAs(accessToken: string, targetId: string) {
    return this.viewAs.start(await this.getSessionUser(accessToken), targetId);
  }

  async endViewAs(accessToken: string, viewAsToken: string | undefined) {
    return this.viewAs.end(await this.getSessionUser(accessToken), viewAsToken);
  }

  private async getSessionUser(accessToken: string) {
    try {
      const claims = await verifyJwt(accessToken);

      const session = await this.validateSession(claims.jti);

      const user = await this.findActiveUserByCurrentUserClaims({
        sub: claims.sub,
        organizationId: claims.organizationId,
        email: claims.email,
      });
      const inspector = await this.prisma.externalInspector.findUnique({ where: { userId: user.id }, select: { visibleBlocks: true, accessUntil: true, revokedAt: true } });
      // An inspector whose access ended or was withdrawn has no session any more; the web client then returns to the sign-in screen.
      if (inspector && (inspector.revokedAt || inspector.accessUntil <= new Date())) throw new Error('Inspector access ended');
      const restricted = inspector ? { ...user, inspector: { visible: inspector.visibleBlocks, accessUntil: inspector.accessUntil.toISOString() } } : user;
      return session.viaBadge ? { ...restricted, kiosk: true } : restricted;
    } catch {
      throw new UnauthorizedException('Invalid token');
    }
  }

  async updatePreferences(userId: string, organizationId: string, input: UpdatePreferencesInput) {
    const user = await this.prisma.user.update({
      where: { id: userId, organizationId },
      data: { ...(input.locale ? { locale: input.locale } : {}), ...(input.helper ? { uiPrefs: input.helper } : {}), ...(input.avatarColor === undefined ? {} : { avatarColor: input.avatarColor }) },
      select: currentUserSelect,
    });

    return this.withRoles(user);
  }

  private async validateSession(jti: string) {
    const session = await this.prisma.session.findFirst({
      where: {
        jti,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!session) {
      throw new Error('Session not found or expired');
    }
    await this.enforceIdleLimit(session);

    return session;
  }

  /**
   * Stage 27.19: a session that has been quiet for longer than the organization allows ends for good. Activity is written at
   * most once a minute so every request does not write to the database.
   */
  private async enforceIdleLimit(session: { id: string; organizationId: string; lastActiveAt: Date }) {
    const { idleMinutes } = await loadSecurityPolicy(this.prisma, session.organizationId);
    const now = Date.now();
    if (idleMinutes > 0 && now - session.lastActiveAt.getTime() > idleMinutes * 60_000) {
      await this.prisma.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date(now) } });
      throw new Error('Session was idle for too long');
    }
    if (now - session.lastActiveAt.getTime() > 60_000) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastActiveAt: new Date(now) } }).catch(() => undefined);
    }
  }

  private async resolveLoginOrganizationId(organizationIdOrSlug: string) {
    const normalizedOrganizationIdOrSlug = organizationIdOrSlug.trim().toLowerCase();

    if (uuidPattern.test(normalizedOrganizationIdOrSlug)) {
      return normalizedOrganizationIdOrSlug;
    }

    const organization = await this.prisma.organization.findFirst({
      where: {
        slug: normalizedOrganizationIdOrSlug,
        status: 'active',
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });

    if (!organization) {
      throw invalidCredentialsException();
    }

    return organization.id;
  }

  private async withRoles(user: CurrentUserRecord): Promise<CurrentUser> {
    const memberships = await this.prisma.membership.findMany({
      where: {
        userId: user.id,
        organizationId: user.organizationId,
      },
      select: {
        role: true,
      },
      orderBy: {
        role: 'asc',
      },
    });

    const { uiPrefs, ...rest } = user;
    const helper = helperPrefsSchema.safeParse(uiPrefs);

    return {
      ...rest,
      roles: memberships.map((membership) => membership.role as UserRole),
      ...(helper.success ? { helper: helper.data } : {}),
    };
  }
}
