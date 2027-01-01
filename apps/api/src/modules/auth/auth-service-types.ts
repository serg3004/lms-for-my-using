import type { Prisma } from '@prisma/client';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { type CurrentUser, type IdentityActivationInput } from './auth.schemas.js';

export type ActivationQr = NonNullable<IdentityActivationInput['qr']>;

export const invalidActivationQr = () => new BadRequestException({ error: { code: 'BAD_REQUEST', message: 'Invalid activation QR', details: [{ code: 'ACTIVATION_QR_INVALID', message: 'Invalid activation QR' }] } });

export const invitationResendIntervalMs = 60_000;

export const invitationOrder = [{ createdAt: 'desc' }, { sendCount: 'desc' }, { id: 'desc' }] satisfies Prisma.UserInvitationOrderByWithRelationInput[];

export type SessionResult = { accessToken: string; refreshToken: string; tokenType: string; user: CurrentUser };

export type TwoFactorChallenge = { twoFactor: 'verify' | 'setup'; challengeToken: string };

export type InvitationUser = { id: string; organizationId: string; email: string; firstName: string; locale: string };

export async function lockInvitationUser(tx: Prisma.TransactionClient, userId: string, organizationId: string) {
  // Activation and invitation changes must acquire the user row before changing any links.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
}

export const logoutAccepted = {
  accepted: true,
} as const;

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function invalidCredentialsException() {
  return new UnauthorizedException({
    error: {
      code: 'AUTH_INVALID_CREDENTIALS',
      message: 'Invalid credentials',
    },
  });
}
