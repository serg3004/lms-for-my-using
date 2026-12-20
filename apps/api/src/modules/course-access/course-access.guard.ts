import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedRequest } from '../auth/public.js';
import { CourseAccessPolicy, CourseResource } from './course-access.policy.js';

const courseScopeKey = 'course-scope';
type Scope = { source: 'param' | 'body'; key: string; resource?: CourseResource };

export const CourseScope = (source: Scope['source'], key: string, resource?: CourseResource) =>
  SetMetadata(courseScopeKey, { source, key, resource } satisfies Scope);

@Injectable()
export class CourseAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly policy: CourseAccessPolicy) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.get<Scope>(courseScopeKey, context.getHandler());
    if (!scope) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.currentUser!;
    const source = scope.source === 'param' ? request.params : request.body;
    const id = source?.[scope.key];
    if (typeof id !== 'string') return true; // validation handles malformed/missing input
    // A person who writes courses needs the «edit» level on a narrowed object; reading (and a learner's progress) needs «open».
    const authors = user.roles.includes('admin') || user.roles.includes('instructor');
    const need = request.method !== 'GET' && authors ? 'edit' : 'open';
    if (scope.resource === 'lesson') await this.policy.assertLessonObjectAccess(id, user, need);
    else if (!scope.resource) await this.policy.assertCourseAccess(id, user, need);
    else if (scope.resource === 'assessment' || scope.resource === 'attempt') await this.policy.assertAssessmentObjectAccess(scope.resource, id, user);
    if (!this.policy.isInstructorScoped(user)) return true;
    if (scope.resource) await this.policy.assertResourceAccess(scope.resource, id, user);
    return true;
  }
}
