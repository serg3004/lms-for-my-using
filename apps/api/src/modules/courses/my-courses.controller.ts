import { Controller, Get, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';

import { paginationQuerySchema } from '../../common/pagination.schema.js';
import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { ObjectAccessList, ObjectAccessListInterceptor } from '../object-access/public.js';
import { MyCoursesService } from './my-courses.service.js';

/** Plan 28.12: the courses of the person in the user portal. */
@Controller('my-courses')
@UseGuards(AuthGuard, RolesGuard)
export class MyCoursesController {
  constructor(private readonly myCourses: MyCoursesService) {}

  @Get()
  @Roles(...rolePolicies.coursesRead)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('course')
  list(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    const { page, pageSize } = paginationQuerySchema.parse(query);
    return this.myCourses.list(request.currentUser!, page, pageSize);
  }
}
