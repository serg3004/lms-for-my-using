import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { type EmployeeLoginInput, type LoginInput } from './auth.schemas.js';
import { verifyPassword } from './passwords.js';
import { loginUserSelect, signedInRecord, type LoginUserRecord } from './current-user-record.js';
import type { ClientContext } from '../../common/device-info.js';
import { loginProtection } from '../../common/observability/metrics.js';
import { loadPasswordPolicy } from './password-policy.js';
import { codedError } from '../../common/coded-error.js';
import { LoginJournal } from './login-journal.js';
import { TwoFactor } from './two-factor-login.js';
import { signChallenge } from './two-factor.js';
import { LoginLockout } from './login-lockout.js';
import { findUserIdByEmployeeNumber, fullNameMatches } from './employee-identity.js';
import { type SessionResult, type TwoFactorChallenge, invalidCredentialsException } from './auth-service-types.js';
import type { AuthPeople } from './auth-people.js';
import type { AuthSessions } from './auth-sessions.js';

/** Signing in with a password or a proved address. */
export class AuthPasswordLogin {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: AuthPeople,
    private readonly twoFactor: TwoFactor,
    private readonly sessions: AuthSessions,
    private readonly guard: { lockout: LoginLockout; journal: LoginJournal },
  ) {}

  async validateLogin(input: LoginInput, context?: ClientContext) {
    const organizationId = await this.people.resolveLoginOrganizationId(input.organizationId);
    await this.people.assertIpAllowed(organizationId, context);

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
    const organizationId = await this.people.resolveLoginOrganizationId(input.organizationId);
    await this.people.assertIpAllowed(organizationId, context);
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
    if (this.guard.lockout.isLocked(user)) {
      loginProtection.inc({ event: 'blocked' });
      await this.guard.journal.record(user, 'blocked', context);
      throw invalidCredentialsException();
    }

    // The password is always checked, so a wrong last name takes as long as a wrong password.
    const passwordValid = await verifyPassword(password, user.passwordHash);
    const isPasswordValid = passwordValid && (lastName === undefined || fullNameMatches(user, lastName));

    if (!isPasswordValid) {
      const locked = await this.guard.lockout.registerFailure(user);
      await this.guard.journal.record(user, locked ? 'locked' : 'failed', context);
      throw invalidCredentialsException();
    }
    await this.guard.lockout.clear(user.id);

    // PR 489: a temporary password works once and only within its term; a second try looks like a wrong password.
    if (user.mustChangePassword && user.temporaryPasswordExpiresAt) {
      if (user.temporaryPasswordUsedAt || user.temporaryPasswordExpiresAt.getTime() <= Date.now()) throw invalidCredentialsException();
      await this.prisma.user.update({ where: { id: user.id }, data: { temporaryPasswordUsedAt: new Date() } });
    }

    // Stage 27.19: a password older than the term of the policy has to be changed; the person gets the forced-change screen.
    const mustChangePassword = user.mustChangePassword || (await this.passwordExpired(user));
    if (mustChangePassword && !user.mustChangePassword) await this.prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: true } });

    return this.people.withRoles(signedInRecord(user, mustChangePassword));
  }

  private async passwordExpired(user: Pick<LoginUserRecord, 'organizationId' | 'passwordChangedAt' | 'createdAt'>) {
    const { maxAgeDays } = await loadPasswordPolicy(this.prisma, user.organizationId);
    if (!maxAgeDays) return false;
    const since = (user.passwordChangedAt ?? user.createdAt).getTime();
    return Date.now() - since > maxAgeDays * 24 * 60 * 60 * 1000;
  }

  /**
   * With the second step on, a right password opens no session yet: the answer is a short-lived challenge, and the session
   * starts only after a right code (or, for the first time, after the app has been enrolled).
   */
  async login(input: LoginInput | EmployeeLoginInput, context?: ClientContext): Promise<SessionResult | TwoFactorChallenge> {
    const user = 'employeeNumber' in input ? await this.validateEmployeeLogin(input, context) : await this.validateLogin(input, context);
    const step = await this.twoFactor.next(user, user.roles);
    if (step) return { twoFactor: step, challengeToken: await signChallenge(user.id, user.organizationId, step) };
    return this.sessions.openSession(user, context);
  }

  // Stage 28.10: a sign-in whose address was proved outside (Google). It passes the lock and the second step of a password
  // sign-in; a password that has to be changed is changed first. The caller has already checked the address list.
  async signInByProvedEmail(organizationId: string, email: string | null, context?: ClientContext): Promise<SessionResult | TwoFactorChallenge> {
    const found = email ? await this.prisma.user.findFirst({
      where: { organizationId, email: { equals: email, mode: 'insensitive' }, status: 'active', deletedAt: null, organization: { status: { not: 'archived' } } },
      select: loginUserSelect,
    }) : null;
    if (!found) throw invalidCredentialsException();
    if (this.guard.lockout.isLocked(found)) {
      await this.guard.journal.record(found, 'blocked', context);
      throw invalidCredentialsException();
    }
    if (found.mustChangePassword || (await this.passwordExpired(found))) {
      throw new ForbiddenException(codedError('FORBIDDEN', 'AUTH_PASSWORD_FIRST', 'Sign in with the password and change it first'));
    }
    const user = await this.people.withRoles(signedInRecord(found, false));
    const step = await this.twoFactor.next(user, user.roles);
    if (step) return { twoFactor: step, challengeToken: await signChallenge(user.id, user.organizationId, step) };
    return this.sessions.openSession(user, context);
  }
}
