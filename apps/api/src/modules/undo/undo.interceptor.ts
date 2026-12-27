import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { mergeMap, type Observable } from 'rxjs';

import type { AuthenticatedRequest } from '../auth/public.js';
import { UndoService } from './undo.service.js';
import type { UndoRuleName } from './undo-rules.js';
import { UNDOABLE_KEY, type KeepsFiles } from './undoable.decorator.js';

const UNDO_HEADER = 'x-undo-id';

/** Around a route marked `@Undoable`: remembers what is there, lets the route delete, then says how to take it back. */
@Injectable()
export class UndoInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector, private readonly undo: UndoService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const rule = context.getType() === 'http' ? this.reflector.get<UndoRuleName | undefined>(UNDOABLE_KEY, context.getHandler()) : undefined;
    if (!rule) return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest & KeepsFiles & { params: Record<string, string> }>();
    const user = request.currentUser;
    if (!user) return next.handle();

    const pending = await this.undo.capture(rule, { organizationId: user.organizationId, userId: user.id, params: request.params });
    if (!pending) return next.handle();
    if (pending.files.length) request.undoKeepsFiles = true;

    return next.handle().pipe(mergeMap(async (result: unknown) => {
      const id = await this.undo.keep(pending, user.organizationId, user.id);
      if (id) http.getResponse<{ setHeader(name: string, value: string): void }>().setHeader(UNDO_HEADER, id);
      return result;
    }));
  }
}
