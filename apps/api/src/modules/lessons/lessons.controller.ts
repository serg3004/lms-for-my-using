import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, isOrgWideGrant } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ContentAccessGuard, ContentRead, CourseAccessGuard, CourseAccessPolicy, CourseScope, isContentReader } from '../course-access/public.js';
import {
  createLessonSchema,
  lessonListQuerySchema,
  CreateLessonInput,
  reorderLessonsSchema,
  ReorderLessonsInput,
  updateLessonStatusSchema,
  updateLessonSchema,
} from './lessons.schemas.js';
import { LessonsService } from './lessons.service.js';
import { Undoable } from '../undo/public.js';

@Controller()
@UseGuards(AuthGuard, RolesGuard, ContentAccessGuard, CourseAccessGuard)
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService, private readonly courseAccess: CourseAccessPolicy) {}

  private async listed(request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return isOrgWideGrant(user) ? {} : this.courseAccess.lessonListScope(user);
  }

  @Get('lessons')
  @Roles(...rolePolicies.lessonsBoardRead)
  async listAllLessons(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.lessonsService.listAllLessons(request.currentUser!.organizationId, lessonListQuerySchema.parse(query), await this.listed(request));
  }

  @Get('lessons/board')
  @Roles(...rolePolicies.lessonsBoardRead)
  async lessonBoard(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.lessonsService.lessonBoard(request.currentUser!.organizationId, lessonListQuerySchema.parse(query), await this.listed(request));
  }

  @Get('courses/:courseId/lessons')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'courseId')
  @ContentRead('course', 'courseId')
  listLessons(@Param('courseId') courseId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.lessonsService.listLessons(courseId, user.organizationId, isContentReader(user));
  }

  @Get('lessons/:id')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  @ContentRead('lesson', 'id')
  getLesson(@Param('id') lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.lessonsService.getLesson(lessonId, request.currentUser!.organizationId);
  }

  @Post('courses/:courseId/lessons')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.lessonsCreate)
  @OrganizationScope('body', 'organizationId')
  @CourseScope('param', 'courseId')
  createLesson(@Param('courseId') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: CreateLessonInput = createLessonSchema.parse({
      ...(typeof body === 'object' && body !== null ? body : {}),
      courseId,
    });

    return this.lessonsService.createLesson(input, request.currentUser?.id ?? null);
  }

  @Patch('courses/:courseId/lessons/order')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'courseId')
  reorderLessons(@Param('courseId') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: ReorderLessonsInput = reorderLessonsSchema.parse(body);

    return this.lessonsService.reorderLessons(courseId, request.currentUser!.organizationId, input.lessonIds);
  }

  @Patch('lessons/:id/status')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  updateLessonStatus(@Param('id') lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateLessonStatusSchema.parse(body);
    return this.lessonsService.updateLessonStatus(lessonId, request.currentUser!.organizationId, input.status, request.currentUser!.id);
  }

  @Patch('lessons/:id')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  updateLesson(@Param('id') lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateLessonSchema.parse(body);
    return this.lessonsService.updateLesson(lessonId, request.currentUser!.organizationId, input, request.currentUser!.id);
  }

  @Undoable('lesson')
  @Delete('lessons/:id')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  deleteLesson(@Param('id') lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.lessonsService.deleteLesson(lessonId, request.currentUser!.organizationId, request.currentUser!.id);
  }
}
