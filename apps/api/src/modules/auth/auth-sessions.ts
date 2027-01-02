import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { type CurrentUser } from './auth.schemas.js';
import { type JwtClaims, signJwt, verifyJwt } from './auth.tokens.js';
import { sessionLimits } from './access-term.js';
import { createRefreshToken } from './auth.refresh-tokens.js';
import { refreshTokenLifetimeMs } from './auth.lifecycle.js';
import { ensureIdentityUser } from './account-switch.js';
import { currentUserSelect } from './current-user-record.js';
import { currentTime } from '../../common/clock.js';
import type { ClientContext } from '../../common/device-info.js';
import { badgeSessionMaxHours, loadBadgePolicy } from '../../common/badge.js';
import { loadSecurityPolicy } from '../../common/security-policy.js';
import { LoginJournal } from './login-journal.js';
import { kioskRestrictedBody } from './kiosk-routes.js';
import { logoutAccepted, invalidCredentialsException } from './auth-service-types.js';
import type { AuthPeople } from './auth-people.js';

/** Opening, checking, renewing and ending sessions. */
export class AuthSessions {
  constructor(
    private readonly prisma: PrismaService,
    private readonly journal: LoginJournal,
    private readonly people: AuthPeople,
  ) {}

  /** Opens a session for a person who has proved who they are. A session by QR is short and is never extended past its term. */
  async startSession(user: CurrentUser, context: ClientContext | undefined, qr?: { hours: number }, badge?: { idleMinutes: number }) {
    const { token, jti, expiresAt } = await signJwt({
      sub: user.id,
      organizationId: user.organizationId,
      email: user.email,
    });
    const refresh = createRefreshToken();
    const limits = await sessionLimits(this.prisma, user, { qr, badge }, { refreshMs: refreshTokenLifetimeMs, badgeHours: badgeSessionMaxHours });
    if (!limits) throw invalidCredentialsException();

    await this.prisma.session.create({
      data: {
        jti,
        userId: user.id,
        organizationId: user.organizationId,
        expiresAt,
        refreshTokenHash: refresh.hash,
        refreshExpiresAt: limits.refreshExpiresAt,
        ...limits.extra,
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

  async openSession(user: CurrentUser, context: ClientContext | undefined) {
    const session = await this.startSession(user, context);
    await this.journal.record(user, 'success', context);
    return session;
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
      user: await this.people.withRoles(user),
    };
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
    await this.people.assertIpAllowed(target.id, context); // The list of the space being entered applies, as at a password sign-in there.
    const person = await ensureIdentityUser(this.prisma, identity.id, target.id);
    const record = await this.prisma.user.findFirst({ where: { id: person.id, organizationId: target.id, status: 'active', deletedAt: null }, select: currentUserSelect });
    if (!record) throw invalidCredentialsException();
    const user = await this.people.withRoles(record);
    const session = await this.startSession(user, context);
    await this.prisma.auditLog.create({ data: { organizationId: target.id, actorId: user.id, action: 'account.space_switched', targetType: 'organization', targetId: target.id, summary: `${user.email} (account owner) entered the space ${target.name}` } });
    return session;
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
  async verifiedClaims(accessToken: string) {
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

  async validateSession(jti: string) {
    const session = await this.prisma.session.findFirst({
      where: {
        jti,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        OR: [{ maxExpiresAt: null }, { maxExpiresAt: { gt: new Date() } }],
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
   * most once a minute so every request does not write to the database, and ten times within a shorter limit: a mark as old
   * as the limit itself would end the session of a person who is at work.
   */
  private async enforceIdleLimit(session: { id: string; organizationId: string; lastActiveAt: Date }) {
    const { idleMinutes } = await loadSecurityPolicy(this.prisma, session.organizationId);
    const now = Date.now();
    if (idleMinutes > 0 && now - session.lastActiveAt.getTime() > idleMinutes * 60_000) {
      await this.prisma.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date(now) } });
      throw new Error('Session was idle for too long');
    }
    const writeAfter = idleMinutes > 0 ? Math.min(60_000, (idleMinutes * 60_000) / 10) : 60_000;
    if (now - session.lastActiveAt.getTime() > writeAfter) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastActiveAt: new Date(now) } }).catch(() => undefined);
    }
  }
}
