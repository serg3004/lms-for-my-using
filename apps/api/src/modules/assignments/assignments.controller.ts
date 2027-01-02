import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';

import { folderFilterOf } from '../../common/folder-filter.schema.js';
import { paginationQuerySchema } from '../../common/pagination.schema.js';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { Roles, isLearnerOnly, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { CourseAccessGuard, CourseScope } from '../course-access/public.js';
import { isInstructorCourseScoped } from '../course-access/public.js';
import { AssignmentsService } from './assignments.service.js';
import {
  createAssignmentSchema,
  CreateAssignmentInput,
  sendAssignmentRemindersSchema,
  updateAssignmentDueSchema,
  updateAssignmentStatusSchema,
} from './assignments.schemas.js';
import { Undoable } from '../undo/public.js';

@Controller('assignments')
@UseGuards(AuthGuard, RolesGuard, CourseAccessGuard)
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Get()
  @Roles(...rolePolicies.assignmentsRead)
  listAssignments(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    const currentUser = request.currentUser!;
    const userId = isLearnerOnly(currentUser.roles) ? currentUser.id : undefined;
    const { page, pageSize } = paginationQuerySchema.parse(query);
    if (isInstructorCourseScoped(currentUser)) {
      return this.assignmentsService.listAssignments(currentUser, { userId, instructorId: currentUser.id, folderId: folderFilterOf(query) }, { page, pageSize });
    }
    return this.assignmentsService.listAssignments(currentUser, { userId, folderId: folderFilterOf(query) }, { page, pageSize });
  }

  @Get(':id')
  @Roles(...rolePolicies.assignmentsRead)
  @CourseScope('param', 'id', 'assignment')
  getAssignment(@Param('id') assignmentId: string, @Req() request: AuthenticatedRequest) {
    return this.assignmentsService.getAssignment(assignmentId, request.currentUser!);
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.assignmentsCreate)
  @OrganizationScope('body', 'organizationId')
  @CourseScope('body', 'courseId')
  createAssignment(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: CreateAssignmentInput = createAssignmentSchema.parse(body);

    return this.assignmentsService.createAssignment(input, request.currentUser!);
  }

  @Patch(':id/status')
  @Roles(...rolePolicies.assignmentsCreate)
  @CourseScope('param', 'id', 'assignment')
  updateAssignmentStatus(
    @Param('id') assignmentId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = updateAssignmentStatusSchema.parse(body);
    return this.assignmentsService.updateAssignmentStatus(
      assignmentId,
      request.currentUser!,
      input.status,
    );
  }

  @Patch(':id/due')
  @Roles(...rolePolicies.assignmentsCreate)
  @CourseScope('param', 'id', 'assignment')
  updateAssignmentDue(@Param('id') assignmentId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateAssignmentDueSchema.parse(body);
    return this.assignmentsService.updateAssignmentDue(assignmentId, request.currentUser!, input.dueAt);
  }

  @Post('reminders')
  @Roles(...rolePolicies.assignmentsCreate)
  sendReminders(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = sendAssignmentRemindersSchema.parse(body);
    return this.assignmentsService.sendReminders(request.currentUser!, input.assignmentIds);
  }

  @Undoable('assignment')
  @Delete(':id')
  @Roles(...rolePolicies.assignmentsCreate)
  @CourseScope('param', 'id', 'assignment')
  deleteAssignment(@Param('id') assignmentId: string, @Req() request: AuthenticatedRequest) {
    return this.assignmentsService.deleteAssignment(assignmentId, request.currentUser!);
  }
}
