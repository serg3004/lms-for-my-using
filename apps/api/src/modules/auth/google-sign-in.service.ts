import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { ClientContext } from '../../common/device-info.js';
import type { GoogleLoginInput } from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import { googleEmail } from './google-login.js';

/** Stage 28.10: the client ID an organization has entered, and the sign-in with a Google account of the same confirmed address. */
@Injectable()
export class GoogleSignInService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  /** For the button of the sign-in page; an unknown organization has none. */
  async client(organization: string) {
    const organizationId = await this.auth.resolveLoginOrganizationId(organization).catch(() => null);
    const row = organizationId ? await this.prisma.organization.findFirst({ where: { id: organizationId, status: { not: 'archived' } }, select: { googleClientId: true } }) : null;
    return { clientId: row?.googleClientId ?? null };
  }

  async settings(organizationId: string) {
    const row = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { googleClientId: true } });
    return { clientId: row.googleClientId ?? '' };
  }

  async saveSettings(organizationId: string, actorId: string, clientId: string) {
    await this.prisma.organization.update({ where: { id: organizationId }, data: { googleClientId: clientId || null } });
    await this.prisma.auditLog.create({ data: { organizationId, actorId, action: 'organization.google_login_updated', targetType: 'organization', targetId: organizationId, summary: clientId ? 'Turned on sign-in with Google' : 'Turned off sign-in with Google' } });
    return { clientId };
  }

  async login(input: GoogleLoginInput, context?: ClientContext) {
    const organizationId = await this.auth.resolveLoginOrganizationId(input.organizationId);
    await this.auth.assertIpAllowed(organizationId, context);
    const { clientId } = await this.client(organizationId);
    const email = clientId ? await googleEmail(input.idToken, clientId, input.nonce) : null;
    return this.auth.signInByProvedEmail(organizationId, email, context);
  }
}
