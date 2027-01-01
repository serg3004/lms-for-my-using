import { applyDecorators, CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor, SetMetadata, UseInterceptors } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { codedError } from '../../common/coded-error.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuthHeaders, resolveAccessToken } from './auth.cookies.js';
import { verifyJwt } from './auth.tokens.js';

/**
 * Plan 28.17 (V9 037): granting rights, taking access away and taking personal data out need the person to have proved
 * who they are a short while ago: a sign-in, or their password (and code of the second step) asked again.
 */
export const CONFIRMATION_WINDOW_MS = 10 * 60 * 1000;

type Proof = { createdAt: Date; confirmedAt: Date | null };
export const provedRecently = (session: Proof, now = Date.now()) =>
  now - Math.max(session.createdAt.getTime(), session.confirmedAt?.getTime() ?? 0) < CONFIRMATION_WINDOW_MS;

export async function currentSession(prisma: PrismaService, headers: AuthHeaders) {
  const { jti } = await verifyJwt(resolveAccessToken(headers).token);
  return prisma.session.findFirst({ where: { jti, revokedAt: null }, select: { id: true, createdAt: true, confirmedAt: true } });
}

type Asked = { body?: unknown; headers: AuthHeaders };
export type NeedsConfirmation = (body: unknown) => boolean;
const metadataKey = 'needsConfirmation';

@Injectable()
class ConfirmationInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService, private readonly reflector: Reflector) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const needed = this.reflector.get<NeedsConfirmation>(metadataKey, context.getHandler());
    const request = context.switchToHttp().getRequest<Asked>();
    if (needed(request.body)) {
      const session = await currentSession(this.prisma, request.headers);
      if (!session || !provedRecently(session)) {
        throw new ForbiddenException(codedError('FORBIDDEN', 'CONFIRMATION_REQUIRED', 'Confirm that it is you to continue'));
      }
    }
    return next.handle();
  }
}

/** Runs after the guards: a person without the right is refused as before and is never asked for a password. */
export const RequiresConfirmation = (needed: NeedsConfirmation = () => true) =>
  applyDecorators(SetMetadata(metadataKey, needed), UseInterceptors(ConfirmationInterceptor));

const field = (value: unknown, name: string) => (value as Record<string, unknown> | undefined)?.[name];
const isRole = (value: unknown) => typeof value === 'string' && value.trim() !== '' && value !== 'learner';

/** A request that gives a role beyond the learner's to one person or to many. */
export const givesRole: NeedsConfirmation = (body) => {
  const people = field(body, 'users');
  return isRole(field(body, 'role')) || (Array.isArray(people) && people.some((person) => isRole(field(person, 'role'))));
};

/** A change of status that closes a person's access. */
export const closesAccess: NeedsConfirmation = (body) => ['suspended', 'archived'].includes(String(field(body, 'status')));
export const bulkClosesAccess: NeedsConfirmation = (body) => ['suspend', 'archive'].includes(String(field(body, 'action')));
