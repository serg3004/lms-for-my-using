import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';

import { folderFilterOf } from '../../common/folder-filter.schema.js';
import { paginationQuerySchema } from '../../common/pagination.schema.js';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { isLearnerOnly, isOrgWideGrant, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import { ObjectAccessGuard, ObjectAccessList, ObjectAccessListInterceptor, ObjectAccessScope } from '../object-access/public.js';
import {
  assignCourseInstructorSchema,
  createCourseSchema,
  CreateCourseInput,
  updateCourseSchema,
  UpdateCourseInput,
  updateCourseStatusSchema,
  setCoursePrerequisitesSchema,
} from './courses.schemas.js';
import { CoursePrerequisitesService } from '../course-prerequisites/public.js';
import { CourseAssignmentStatsService } from './course-assignment-stats.service.js';
import { CourseEnrollmentService } from './course-enrollment.service.js';
import { CoursesService } from './courses.service.js';
import { Undoable } from '../undo/public.js';

@Controller('courses')
@UseGuards(AuthGuard, RolesGuard)
export class CoursesController {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly courseAccess: CourseAccessPolicy,
    private readonly prerequisites: CoursePrerequisitesService,
    private readonly assignmentStats: CourseAssignmentStatsService,
    private readonly enrollment: CourseEnrollmentService,
  ) {}

  private async visibility(user: NonNullable<AuthenticatedRequest['currentUser']>) {
    if (isOrgWideGrant(user)) return {};
    return { hideDrafts: isLearnerOnly(user.roles), hiddenIds: await this.courseAccess.hiddenCourseIds(user) };
  }

  @Get()
  @Roles(...rolePolicies.coursesRead)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('course')
  async listCourses(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    const { page, pageSize } = paginationQuerySchema.parse(query);
    const user = request.currentUser!;
    const instructorId = this.courseAccess.isInstructorScoped(user) ? user.id : undefined;
    const wantsStats = typeof query === 'object' && query !== null && (query as Record<string, unknown>).stats === '1';
    const listed = await this.coursesService.listCourses(user.organizationId, { page, pageSize }, { instructorId, visibility: await this.visibility(user), folderId: folderFilterOf(query) });
    return wantsStats ? { ...listed, items: await this.assignmentStats.attach(user.organizationId, listed.items) } : listed;
  }

  @Get('summary')
  @Roles(...rolePolicies.coursesRead)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('course')
  async listCourseSummaries(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    const { page, pageSize } = paginationQuerySchema.parse(query);
    const user = request.currentUser!;
    const instructorId = this.courseAccess.isInstructorScoped(user) ? user.id : undefined;
    return this.coursesService.listCourseSummaries(user.organizationId, page, pageSize, instructorId, await this.visibility(user));
  }

  // Stage 28.10: declared before `:id` so the word is never read as an id.
  @Get('self-enrollment')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.coursesRead)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('course')
  selfEnrollmentCatalog(@Req() request: AuthenticatedRequest) {
    return this.enrollment.catalog(request.currentUser!);
  }

  @Post(':id/self-enrollment')
  @Roles(...rolePolicies.coursesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('course', 'id', 'open')
  enrollSelf(@Param('id', ParseUUIDPipe) courseId: string, @Req() request: AuthenticatedRequest) {
    return this.enrollment.enroll(courseId, request.currentUser!);
  }

  @Get(':id')
  @Roles(...rolePolicies.coursesRead)
  async getCourse(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user);
    return this.coursesService.getCourse(courseId, user.organizationId, isLearnerOnly(user.roles) && !isOrgWideGrant(user));
  }

  @Get(':id/prerequisites')
  @Roles(...rolePolicies.coursesRead)
  async listPrerequisites(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user);
    return this.prerequisites.list(courseId, user.organizationId);
  }

  @Put(':id/prerequisites')
  @Roles(...rolePolicies.coursesCreate)
  async setPrerequisites(@Param('id') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user, 'edit');
    const { courseIds } = setCoursePrerequisitesSchema.parse(body);
    return this.prerequisites.replace(courseId, user.organizationId, courseIds, user.id);
  }

  /** Stage 27.6: is the course open for the signed-in person, and which required courses are still missing. */
  @Get(':id/lock')
  @Roles(...rolePolicies.coursesRead)
  async getLockState(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user);
    return this.prerequisites.lockState(courseId, user.id, user.organizationId);
  }

  @Get(':id/completion')
  @Roles(...rolePolicies.coursesRead)
  async getCourseCompletion(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    const currentUser = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, currentUser);
    return this.coursesService.getCourseCompletion(courseId, currentUser.id, currentUser.organizationId);
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.coursesCreate)
  @OrganizationScope('body', 'organizationId')
  async createCourse(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: CreateCourseInput = createCourseSchema.parse(body);

    return this.coursesService.createCourse(input, request.currentUser!);
  }

  @Patch(':id')
  @Roles(...rolePolicies.coursesCreate)
  async updateCourse(@Param('id') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: UpdateCourseInput = updateCourseSchema.parse(body);
    await this.courseAccess.assertCourseAccess(courseId, request.currentUser!, 'edit');
    return this.coursesService.updateCourse(courseId, request.currentUser!.organizationId, input, request.currentUser!.id);
  }

  @Patch(':id/status')
  @Roles(...rolePolicies.coursesCreate)
  async updateCourseStatus(@Param('id') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateCourseStatusSchema.parse(body);
    await this.courseAccess.assertCourseAccess(courseId, request.currentUser!, 'edit');
    return this.coursesService.updateCourseStatus(courseId, request.currentUser!.organizationId, input.status, request.currentUser!.id);
  }

  @Undoable('course')
  @Delete(':id')
  @Roles(...rolePolicies.coursesCreate)
  async deleteCourse(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    await this.courseAccess.assertCourseAccess(courseId, request.currentUser!, 'edit');
    return this.coursesService.deleteCourse(courseId, request.currentUser!.organizationId, request.currentUser!.id);
  }

  @Get(':id/instructors')
  @Roles(...rolePolicies.coursesRead)
  async listInstructors(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user);
    return this.coursesService.listInstructors(courseId, user.organizationId);
  }

  @Post(':id/instructors')
  @Roles(...rolePolicies.coursesCreate)
  async addInstructor(@Param('id') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const input = assignCourseInstructorSchema.parse(body);
    await this.courseAccess.assertCourseAccess(courseId, user, 'edit');
    return this.coursesService.addInstructor(courseId, user.organizationId, input);
  }

  @Undoable('courseInstructor')
  @Delete(':id/instructors/:instructorId')
  @Roles(...rolePolicies.coursesCreate)
  async removeInstructor(
    @Param('id') courseId: string,
    @Param('instructorId') instructorId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user, 'edit');
    return this.coursesService.removeInstructor(courseId, user.organizationId, instructorId);
  }
}
