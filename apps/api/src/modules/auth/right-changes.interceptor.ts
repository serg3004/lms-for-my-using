import { Injectable, Optional, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { mergeMap, type Observable } from 'rxjs';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from './auth.schemas.js';
import { rightChanges } from './role-right-overrides.js';

/**
 * Stage 28.9: what the matrix «Роли и права» adds to or takes from the built-in roles goes with the person's own answer,
 * so that screens match the server. The server itself decides in the guard, not by this.
 */
@Injectable()
export class RightChangesInterceptor implements NestInterceptor {
  // Optional as the session store of the controller is: the route tests build the controller without a database.
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  intercept(_context: ExecutionContext, next: CallHandler<CurrentUser>): Observable<unknown> {
    const { prisma } = this;
    if (!prisma) return next.handle();
    return next.handle().pipe(mergeMap(async (user) => {
      const rights = await rightChanges(prisma, user.organizationId, user.id, user.roles);
      return rights.granted.length || rights.revoked.length ? { ...user, rights } : user;
    }));
  }
}
