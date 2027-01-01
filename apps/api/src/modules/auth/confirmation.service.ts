import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { codedError } from '../../common/coded-error.js';
import { maskIp } from '../../common/device-info.js';
import { getTelemetryContext } from '../../common/telemetry/telemetry-context.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthHeaders } from './auth.cookies.js';
import type { CurrentUser } from './auth.schemas.js';
import { CONFIRMATION_WINDOW_MS, currentSession, provedRecently } from './confirmation.js';
import { verifyPassword } from './passwords.js';
import { TwoFactor } from './two-factor-login.js';

/** Wrong answers one person may give within the window before they have to wait. */
const MAX_WRONG = 5;

/** Plan 28.17: asks a signed-in person again who they are, with the password and the second step they already have. */
@Injectable()
export class ConfirmationService {
  private readonly twoFactor: TwoFactor;

  constructor(private readonly prisma: PrismaService) {
    this.twoFactor = new TwoFactor(prisma);
  }

  async state(actor: CurrentUser, headers: AuthHeaders) {
    const session = await currentSession(this.prisma, headers);
    return { confirmed: Boolean(session && provedRecently(session)), needsCode: (await this.twoFactor.next(actor, [])) === 'verify' };
  }

  async confirm(actor: CurrentUser, headers: AuthHeaders, password: string, code: string | undefined) {
    const wrong = await this.prisma.auditLog.count({ where: { organizationId: actor.organizationId, actorId: actor.id, action: 'auth.confirmation_failed', createdAt: { gt: new Date(Date.now() - CONFIRMATION_WINDOW_MS) } } });
    if (wrong >= MAX_WRONG) throw new HttpException('Too many wrong answers, try again later', HttpStatus.TOO_MANY_REQUESTS);

    const person = await this.prisma.user.findFirst({ where: { id: actor.id, organizationId: actor.organizationId, deletedAt: null }, select: { passwordHash: true } });
    const session = await currentSession(this.prisma, headers);
    const passwordRight = Boolean(person?.passwordHash) && (await verifyPassword(password, person!.passwordHash!));
    const codeNeeded = (await this.twoFactor.next(actor, [])) === 'verify';
    // The code is looked at only after the password, so a wrong password never spends a recovery code.
    // A missing code is checked like a wrong one: what was sent never decides whether the check runs.
    const right = passwordRight && (!codeNeeded || (await this.twoFactor.verifyCode(actor, code ?? '')));
    if (!session || !right) {
      await this.journal(actor, 'auth.confirmation_failed', 'A confirmation of identity was refused');
      throw new BadRequestException(codedError('BAD_REQUEST', 'CONFIRMATION_FAILED', 'The password or the code is wrong'));
    }
    await this.prisma.session.update({ where: { id: session.id }, data: { confirmedAt: new Date() } });
    await this.journal(actor, 'auth.confirmed', 'Identity was confirmed for a protected action');
  }

  /** Written directly, as the other entries of sign-in are: the journal's module depends on this one. */
  private async journal(actor: CurrentUser, action: 'auth.confirmed' | 'auth.confirmation_failed', summary: string) {
    await this.prisma.auditLog.create({
      data: { organizationId: actor.organizationId, actorId: actor.id, action, targetType: 'user', targetId: actor.id, summary, ipMasked: maskIp(getTelemetryContext()?.ip) },
    });
  }
}
