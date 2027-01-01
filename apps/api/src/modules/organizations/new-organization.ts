import { ForbiddenException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';

/**
 * Plan 28.17: an administrator of one organization is not the administrator of the installation. Only the owner of an
 * account may add an organization, and it belongs to that account with the account's plan, never to nobody.
 */
export async function ownerOrigin(prisma: PrismaService, actor: CurrentUser) {
  const origin = await prisma.organization.findFirst({
    where: { id: actor.organizationId, deletedAt: null, account: { identities: { some: { isOwner: true, users: { some: { id: actor.id, organizationId: actor.organizationId } } } } } },
    select: { accountId: true, plan: true },
  });
  if (!origin?.accountId || actor.viewAs || actor.kiosk || actor.inspector) throw new ForbiddenException('Only the account owner can add organizations');
  return { accountId: origin.accountId, plan: origin.plan };
}

/** Plan 28.17: nobody creates an organization without signing in, unless the installation opens it. */
export function assertRegistrationOpen() {
  if (process.env['PUBLIC_ORGANIZATION_REGISTRATION'] !== 'open') throw new ForbiddenException('Registration of new organizations is closed');
}
