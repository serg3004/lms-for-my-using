import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { currentUserSelect } from './current-user-record.js';
import type { ClientContext } from '../../common/device-info.js';
import { codedError } from '../../common/coded-error.js';
import { LoginJournal } from './login-journal.js';
import { TwoFactor } from './two-factor-login.js';
import { verifyChallenge } from './two-factor.js';
import { LoginLockout } from './login-lockout.js';
import { invalidCredentialsException } from './auth-service-types.js';
import type { AuthPeople } from './auth-people.js';
import type { AuthSessions } from './auth-sessions.js';
import type { AuthPasswords } from './auth-passwords.js';

/** The second sign-in factor. */
export class AuthSecondFactor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: AuthPeople,
    private readonly twoFactor: TwoFactor,
    private readonly sessions: AuthSessions,
    private readonly guard: { lockout: LoginLockout; journal: LoginJournal; passwords: AuthPasswords },
  ) {}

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
    if (!user || this.guard.lockout.isLocked(user)) throw invalidCredentialsException();
    return user;
  }

  /** Counts a wrong code like a wrong password, so the code cannot be guessed. */
  private async twoFactorFailed(user: { id: string; organizationId: string; email: string; firstName: string; locale: string; loginLockedUntil: Date | null }, context: ClientContext | undefined): Promise<never> {
    const locked = await this.guard.lockout.registerFailure(user);
    await this.guard.journal.record(user, locked ? 'locked' : 'two_factor_failed', context);
    throw invalidCredentialsException();
  }

  async loginWithCode(challengeToken: string, code: string, context?: ClientContext) {
    const record = await this.challengePerson(challengeToken, 'verify');
    await this.people.assertIpAllowed(record.organizationId, context);
    if (!(await this.twoFactor.verifyCode(record, code))) return this.twoFactorFailed(record, context);
    await this.guard.lockout.clear(record.id);
    return this.sessions.openSession(await this.people.withRoles(record), context);
  }

  /** The first sign-in of a person whose role requires the second step: the secret and the address for the QR code. */
  async twoFactorSetupStart(challengeToken: string) {
    const record = await this.challengePerson(challengeToken, 'setup');
    return this.twoFactor.beginSetup(record, record.email);
  }

  async twoFactorSetupFinish(challengeToken: string, code: string, context?: ClientContext) {
    const record = await this.challengePerson(challengeToken, 'setup');
    await this.people.assertIpAllowed(record.organizationId, context);
    const recoveryCodes = await this.twoFactor.confirmSetup(record, code);
    if (!recoveryCodes) return this.twoFactorFailed(record, context);
    await this.guard.lockout.clear(record.id);
    return { ...(await this.sessions.openSession(await this.people.withRoles(record), context)), recoveryCodes };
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
    await this.guard.passwords.assertOwnPassword(user.id, password);
    await this.twoFactor.disable(user, user.roles);
    return { enabled: false };
  }

  async twoFactorNewRecoveryCodes(accessToken: string, password: string) {
    const { user } = await this.twoFactorSelf(accessToken);
    await this.guard.passwords.assertOwnPassword(user.id, password);
    return { recoveryCodes: await this.twoFactor.regenerateRecoveryCodes(user) };
  }

  /** An administrator removes the app of a person who lost the phone. */
  resetTwoFactor(person: { id: string; organizationId: string }, actorId: string) {
    return this.twoFactor.reset(person, actorId);
  }

  private async twoFactorSelf(accessToken: string) {
    const claims = await this.sessions.verifiedClaims(accessToken);
    const user = await this.people.findActiveUserByCurrentUserClaims({ sub: claims.sub, organizationId: claims.organizationId, email: claims.email });
    return { user: await this.people.withRoles(user) };
  }
}
