import { UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { type UpdatePreferencesInput } from './auth.schemas.js';
import { verifyJwt } from './auth.tokens.js';
import { currentUserSelect } from './current-user-record.js';
import { ViewAs } from './view-as.js';
import type { AuthSessions } from './auth-sessions.js';
import type { AuthPeople } from './auth-people.js';

/** Who is signed in now, their preferences and looking at the app as someone else. */
export class AuthSelf {
  constructor(
    private readonly viewAs: ViewAs,
    private readonly sessions: AuthSessions,
    private readonly people: AuthPeople,
    private readonly prisma: PrismaService,
  ) {}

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

      const session = await this.sessions.validateSession(claims.jti);

      const user = await this.people.findActiveUserByCurrentUserClaims({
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

    return this.people.withRoles(user);
  }
}
