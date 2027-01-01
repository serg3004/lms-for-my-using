import type { Prisma } from '@prisma/client';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { currentUserSelect } from './current-user-record.js';
import type { ClientContext } from '../../common/device-info.js';
import { loadQrLoginPolicy } from '../../common/qr-login.js';
import { loadBadgePolicy } from '../../common/badge.js';
import { LoginJournal } from './login-journal.js';
import { Badges } from './badge.js';
import { QrLogin } from './qr-login.js';
import type { AuthPeople } from './auth-people.js';
import type { AuthSessions } from './auth-sessions.js';

/** Signing in by a QR code or a badge. */
export class AuthCards {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: AuthPeople,
    private readonly sessions: AuthSessions,
    private readonly journal: LoginJournal,
    private readonly codes: { qr: QrLogin; badges: Badges },
  ) {}

  /** PR 505: a device without a password asks for a sign-in and shows the code as a QR. */
  qrStart(context?: ClientContext) {
    return this.codes.qr.start(context);
  }

  /** PR 505: the device asks whether the phone decided; on a confirmation it gets its own session. */
  async qrStatus(pollToken: string, context?: ClientContext) {
    const result = await this.codes.qr.claim(pollToken, (person) => this.codes.qr.mayUse(person));
    if (result.status !== 'approved') return result;
    const record = await this.prisma.user.findFirst({ where: { id: result.userId, status: 'active', deletedAt: null }, select: { ...currentUserSelect, locale: true } });
    if (!record) return { status: 'denied' as const };
    await this.people.assertIpAllowed(record.organizationId, context);
    const user = await this.people.withRoles(record);
    const policy = await loadQrLoginPolicy(this.prisma, user.organizationId);
    const session = await this.sessions.startSession(user, context, { hours: policy.sessionHours });
    await this.journal.record(user, 'qr', context);
    await this.codes.qr.notify(record, result.device);
    return { status: 'approved' as const, ...session };
  }

  async qrInspect(accessToken: string, code: string) {
    await this.sessions.verifiedClaims(accessToken);
    return this.codes.qr.inspect(code);
  }

  /** PR 505: only a person who is signed in with a password can confirm; a session got by QR cannot confirm another. */
  async qrDecide(accessToken: string, code: string, decision: 'approved' | 'denied') {
    const claims = await this.sessions.verifiedClaims(accessToken);
    const session = await this.prisma.session.findUnique({ where: { jti: claims.jti }, select: { viaQr: true } });
    if (decision === 'approved' && session?.viaQr) throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Sign-in by QR is not available', details: [{ code: 'QR_LOGIN_NOT_ALLOWED', message: 'Sign-in by QR is not available' }] } });
    const person = await this.prisma.user.findFirst({
      where: { id: claims.sub, organizationId: claims.organizationId, status: 'active', deletedAt: null },
      select: { id: true, organizationId: true, status: true, mustChangePassword: true, loginLockedUntil: true },
    });
    if (!person) throw new UnauthorizedException('Invalid token');
    return this.codes.qr.decide(person, code, decision);
  }

  /**
   * PR 506: one scan of a badge, with the PIN when the organization asks for it. The answer is "a PIN is needed", a kiosk
   * session, or the same refusal for every wrong thing. The session reaches only assigned work (see `kiosk-routes.ts`).
   */
  async badgeLogin(token: string, pin: string | undefined, context?: ClientContext) {
    const result = await this.codes.badges.login(token, pin, {
      record: async (person, outcome) => { await this.journal.record(person, outcome, context); },
      // Before the PIN is compared: from a foreign address the answer must not tell whether the PIN was right.
      allow: (organizationId) => this.people.assertIpAllowed(organizationId, context),
    });
    if (result.status === 'pinRequired') return result;
    const record = await this.prisma.user.findFirst({ where: { id: result.userId, status: 'active', deletedAt: null }, select: currentUserSelect });
    if (!record) throw new UnauthorizedException({ error: { code: 'BADGE_INVALID', message: 'The badge or the PIN is not valid' } });
    const user = await this.people.withRoles(record);
    const policy = await loadBadgePolicy(this.prisma, user.organizationId);
    const session = await this.sessions.startSession(user, context, undefined, { idleMinutes: policy.idleMinutes });
    await this.journal.record(user, 'badge', context);
    return { status: 'ok' as const, ...session, user: { ...session.user, kiosk: true } };
  }

  /** The employee's own badge: the state, a lost report, a new PIN. A kiosk session can do none of it. */
  async ownBadgeState(accessToken: string) {
    const claims = await this.sessions.verifiedClaims(accessToken);
    return this.codes.badges.ownState(claims.sub, claims.organizationId);
  }

  async reportOwnBadgeLost(accessToken: string) {
    const claims = await this.sessions.verifiedClaims(accessToken);
    return this.codes.badges.markLost(claims.sub, claims.organizationId);
  }

  async changeOwnBadgePin(accessToken: string, pin: string) {
    const claims = await this.sessions.verifiedClaims(accessToken);
    return this.codes.badges.changeOwnPin(claims.sub, claims.organizationId, pin);
  }

  issueBadge(userId: string, organizationId: string, actorId: string, scope?: Prisma.UserWhereInput) {
    return this.codes.badges.issue(userId, organizationId, actorId, scope);
  }

  revokeBadge(userId: string, organizationId: string, actorId: string, scope?: Prisma.UserWhereInput) {
    return this.codes.badges.revoke(userId, organizationId, actorId, scope);
  }

  resetBadgePin(userId: string, organizationId: string, actorId: string, scope?: Prisma.UserWhereInput) {
    return this.codes.badges.resetPin(userId, organizationId, actorId, scope);
  }

  badgeStateFor(userId: string, organizationId: string, scope?: Prisma.UserWhereInput) {
    return this.codes.badges.stateFor(userId, organizationId, scope);
  }
}
