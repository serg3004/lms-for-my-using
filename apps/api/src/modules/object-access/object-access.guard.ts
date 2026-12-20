import { CanActivate, CallHandler, ExecutionContext, Injectable, NestInterceptor, Optional, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map } from 'rxjs';

import type { AuthenticatedRequest } from '../auth/public.js';
import type { ObjectType } from './object-access.schemas.js';
import { ObjectAccessService } from './object-access.service.js';

const scopeKey = 'object-access-scope';
const listKey = 'object-access-list';
type Scope = { type: ObjectType; param: string; need: 'open' | 'edit' };

/** Stage 27.15: the route opens (or changes) the object named by a path parameter; a person outside its list gets a 404 (or a 403 at `view`). */
export const ObjectAccessScope = (type: ObjectType, param: string, need: Scope['need'] = 'open') =>
  SetMetadata(scopeKey, { type, param, need } satisfies Scope);

/** Stage 27.15: the list the route returns drops the objects that the person may not open. */
export const ObjectAccessList = (type: ObjectType) => SetMetadata(listKey, type);

@Injectable()
export class ObjectAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @Optional() private readonly access?: ObjectAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.get<Scope | undefined>(scopeKey, context.getHandler());
    if (!scope || !this.access) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.currentUser;
    const id = request.params?.[scope.param];
    if (!user || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return true; // validation of the id belongs to the route
    const actor = { id: user.id, organizationId: user.organizationId, roles: user.roles };
    // Only the people who author may be held to the «edit» level; a learner or a manager using the object needs «open».
    const authors = user.roles.includes('admin') || user.roles.includes('instructor');
    if (scope.need === 'edit' && authors) await this.access.assertEdit(actor, scope.type, id);
    else await this.access.assertOpen(actor, scope.type, id);
    return true;
  }
}

@Injectable()
export class ObjectAccessListInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector, @Optional() private readonly access?: ObjectAccessService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const type = this.reflector.get<ObjectType | undefined>(listKey, context.getHandler());
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().currentUser;
    if (!type || !user || !this.access) return next.handle();
    const hidden = await this.access.hiddenIds({ id: user.id, organizationId: user.organizationId, roles: user.roles }, type);
    if (hidden.size === 0) return next.handle();
    const visible = (item: unknown) => !(item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' && hidden.has(item.id));
    return next.handle().pipe(map((result: unknown) => {
      if (Array.isArray(result)) return result.filter(visible);
      if (result && typeof result === 'object' && 'items' in result && Array.isArray(result.items)) {
        const items = result.items.filter(visible);
        const removed = result.items.length - items.length;
        const total = 'total' in result && typeof result.total === 'number' ? { total: Math.max(0, result.total - removed) } : {};
        return { ...result, items, ...total };
      }
      return result;
    }));
  }
}
