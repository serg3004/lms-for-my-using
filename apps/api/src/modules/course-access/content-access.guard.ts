import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedRequest } from '../auth/public.js';
import { ContentAccessPolicy, type ContentSubject } from './content-access.policy.js';

const contentKey = 'content-read';
type Scope = { subject: ContentSubject; param: string };

/** The route reads the content named by a path parameter: a reader who may not read it gets `content_unavailable`. */
export const ContentRead = (subject: ContentSubject, param: string) => SetMetadata(contentKey, { subject, param } satisfies Scope);

@Injectable()
export class ContentAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly policy: ContentAccessPolicy) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.get<Scope | undefined>(contentKey, context.getHandler());
    if (!scope) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const id = request.params?.[scope.param];
    // The shape of the id belongs to the route; without a user the earlier guards have already refused.
    if (!request.currentUser || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return true;
    await this.policy.assertReadable(scope.subject, id, request.currentUser);
    return true;
  }
}
