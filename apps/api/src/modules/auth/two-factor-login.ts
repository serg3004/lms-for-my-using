import { ConflictException, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';

import { maskIp } from '../../common/device-info.js';
import { getTelemetryContext } from '../../common/telemetry/telemetry-context.js';
import { codedError } from '../../common/coded-error.js';
import { loadSecurityPolicy } from '../../common/security-policy.js';
import { PrismaService } from '../../database/prisma.service.js';
import { accessTerm } from './access-term.js';
import { decryptSecret, encryptSecret, hashRecoveryCode, looksLikeRecoveryCode, newRecoveryCodes, newTwoFactorSecret, otpauthUri, verifyTotp } from './two-factor.js';

type Person = { id: string; organizationId: string };
type Action = 'user.two_factor_enabled' | 'user.two_factor_disabled' | 'user.two_factor_reset' | 'user.two_factor_recovery_used';

/**
 * Stage 27.19: enrolment and checking of the second sign-in step. A person is asked for a code when they have confirmed an
 * authenticator app, or when their role is one the organization requires it for (then the first sign-in enrols the app).
 */
export class TwoFactor {
  private readonly logger = new Logger(TwoFactor.name);

  constructor(private readonly prisma: PrismaService) {}

  async isRequired(person: Person, roles: readonly string[]): Promise<boolean> {
    const policy = await loadSecurityPolicy(this.prisma, person.organizationId);
    return roles.some((role) => (policy.twoFactorRoles as readonly string[]).includes(role));
  }

  private async confirmed(person: Person) {
    return this.prisma.userTwoFactor.findFirst({ where: { userId: person.id, organizationId: person.organizationId, confirmedAt: { not: null } } });
  }

  /** What the sign-in must do next: ask for a code, enrol an app first, or nothing. */
  async next(person: Person, roles: readonly string[]): Promise<'verify' | 'setup' | null> {
    const term = await accessTerm(this.prisma, person);
    // Plan 28.17: a finished term of access is refused like a wrong password, before any second step.
    if (term && term <= new Date()) throw new UnauthorizedException({ error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials' } });
    if (await this.confirmed(person)) return 'verify';
    return term || (await this.isRequired(person, roles)) ? 'setup' : null;
  }

  async status(person: Person, roles: readonly string[]) {
    const record = await this.confirmed(person);
    return { enabled: Boolean(record), required: await this.isRequired(person, roles), recoveryCodesLeft: record?.recoveryHashes.length ?? 0 };
  }

  /** A fresh secret for an app that is not confirmed yet; asking again replaces the earlier unconfirmed one. */
  async beginSetup(person: Person, account: string) {
    if (await this.confirmed(person)) throw new ConflictException(codedError('CONFLICT', 'TWO_FACTOR_ALREADY_ON', 'Two-step sign-in is already on'));
    const organization = await this.prisma.organization.findFirst({ where: { id: person.organizationId }, select: { name: true } });
    const secret = newTwoFactorSecret();
    const secretEncrypted = encryptSecret(secret);
    await this.prisma.userTwoFactor.upsert({
      where: { userId: person.id },
      create: { userId: person.id, organizationId: person.organizationId, secretEncrypted },
      update: { secretEncrypted, confirmedAt: null, lastUsedStep: null, recoveryHashes: [] },
    });
    return { secret, otpauthUri: otpauthUri(secret, account, organization?.name ?? 'LMS') };
  }

  /** Turns the app on when the code from it is right; the recovery codes are returned this once. */
  async confirmSetup(person: Person, code: string): Promise<string[] | null> {
    const record = await this.prisma.userTwoFactor.findFirst({ where: { userId: person.id, organizationId: person.organizationId, confirmedAt: null } });
    if (!record) throw new NotFoundException('Start the setup first');
    const step = verifyTotp(decryptSecret(record.secretEncrypted), code, null);
    if (step === null) return null;
    const { codes, hashes } = newRecoveryCodes();
    await this.prisma.userTwoFactor.update({ where: { userId: person.id }, data: { confirmedAt: new Date(), lastUsedStep: step, recoveryHashes: hashes } });
    await this.audit(person, person.id, 'user.two_factor_enabled', 'Two-step sign-in was turned on');
    return codes;
  }

  /** True for a right code of the app (each one counts once) or a right recovery code (spent when used). */
  async verifyCode(person: Person, code: string): Promise<boolean> {
    const record = await this.confirmed(person);
    if (!record) return false;
    if (looksLikeRecoveryCode(code)) {
      const hash = hashRecoveryCode(code);
      if (!record.recoveryHashes.includes(hash)) return false;
      const changed = await this.prisma.userTwoFactor.updateMany({
        where: { userId: person.id, recoveryHashes: { has: hash } },
        data: { recoveryHashes: record.recoveryHashes.filter((item) => item !== hash) },
      });
      if (changed.count === 0) return false;
      await this.audit(person, person.id, 'user.two_factor_recovery_used', 'A recovery code of the two-step sign-in was used');
      return true;
    }
    const step = verifyTotp(decryptSecret(record.secretEncrypted), code, record.lastUsedStep);
    if (step === null) return false;
    // A code is accepted once: only the request that moves the step forward wins.
    const changed = await this.prisma.userTwoFactor.updateMany({
      where: { userId: person.id, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
      data: { lastUsedStep: step },
    });
    return changed.count > 0;
  }

  /** The person turns it off themselves; refused while their role requires it. */
  async disable(person: Person, roles: readonly string[]) {
    if (await this.isRequired(person, roles)) throw new ConflictException(codedError('CONFLICT', 'TWO_FACTOR_REQUIRED', 'Your role requires two-step sign-in'));
    const removed = await this.prisma.userTwoFactor.deleteMany({ where: { userId: person.id, organizationId: person.organizationId } });
    if (removed.count > 0) await this.audit(person, person.id, 'user.two_factor_disabled', 'Two-step sign-in was turned off');
  }

  async regenerateRecoveryCodes(person: Person): Promise<string[]> {
    if (!(await this.confirmed(person))) throw new NotFoundException('Two-step sign-in is not on');
    const { codes, hashes } = newRecoveryCodes();
    await this.prisma.userTwoFactor.update({ where: { userId: person.id }, data: { recoveryHashes: hashes } });
    return codes;
  }

  /** An administrator removes the app of a person who lost the phone; the next sign-in enrols a new one when the role requires it. */
  async reset(person: Person, actorId: string) {
    const removed = await this.prisma.userTwoFactor.deleteMany({ where: { userId: person.id, organizationId: person.organizationId } });
    await this.prisma.session.updateMany({ where: { userId: person.id, organizationId: person.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit(person, actorId, 'user.two_factor_reset', 'Two-step sign-in was reset by an administrator');
    return { removed: removed.count > 0 };
  }

  /** Written straight to the audit table: the audit module depends on auth. Best effort, like AuditLogService.record. */
  private async audit(person: Person, actorId: string, action: Action, summary: string) {
    await this.prisma.auditLog.create({
      data: { organizationId: person.organizationId, actorId, action, targetType: 'user', targetId: person.id, summary, metadata: {}, ipMasked: maskIp(getTelemetryContext()?.ip) },
    }).catch(() => {
      this.logger.error('Failed to record the two-step sign-in change in the audit log');
    });
  }
}
