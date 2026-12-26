import { Body, Controller, Param, Patch, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { CourseAccessGuard, CourseScope } from '../course-access/public.js';
import { AssignmentProgressService } from './assignment-progress.service.js';
import { recordAssignmentProgressSchema } from './assignments.schemas.js';

/** Stage 28.5: the progress a member of the staff records by hand. */
@Controller('assignments')
@UseGuards(AuthGuard, RolesGuard, CourseAccessGuard)
export class AssignmentProgressController {
  constructor(private readonly progress: AssignmentProgressService) {}

  @Patch(':id/progress')
  @Roles(...rolePolicies.assignmentsCreate)
  @CourseScope('param', 'id', 'assignment')
  recordProgress(@Param('id') assignmentId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.progress.recordProgress(assignmentId, request.currentUser!, recordAssignmentProgressSchema.parse(body));
  }
}
