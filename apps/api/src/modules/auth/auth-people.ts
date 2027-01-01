import { ForbiddenException } from '@nestjs/common';
import { helperPrefsSchema } from '@lms/shared/helper';
import { PrismaService } from '../../database/prisma.service.js';
import { type CurrentUser, type LoginInput, type UserRole } from './auth.schemas.js';
import { type JwtClaims } from './auth.tokens.js';
import { currentUserSelect, type CurrentUserRecord } from './current-user-record.js';
import type { ClientContext } from '../../common/device-info.js';
import { loginProtection } from '../../common/observability/metrics.js';
import { loadSecurityPolicy } from '../../common/security-policy.js';
import { codedError } from '../../common/coded-error.js';
import { ipAllowed } from '../../common/ip-allowlist.js';
import { uuidPattern, invalidCredentialsException } from './auth-service-types.js';

/** Finding the person behind a sign-in and what they are allowed to be. */
export class AuthPeople {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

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

  async resolveLoginOrganizationId(organizationIdOrSlug: string) {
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

  async withRoles(user: CurrentUserRecord): Promise<CurrentUser> {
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

  /** Stage 27.19: an organization may let people sign in only from listed addresses; checked before the account is looked up. */
  async assertIpAllowed(organizationId: string, context: ClientContext | undefined) {
    const { allowedIpRanges } = await loadSecurityPolicy(this.prisma, organizationId);
    if (ipAllowed(context?.ip, allowedIpRanges)) return;
    loginProtection.inc({ event: 'blocked' });
    throw new ForbiddenException(codedError('FORBIDDEN', 'AUTH_IP_NOT_ALLOWED', 'Sign-in from this address is not allowed'));
  }
}
