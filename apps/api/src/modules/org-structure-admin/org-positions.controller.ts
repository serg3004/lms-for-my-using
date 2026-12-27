import { Body, Controller, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrgPositionsService } from './org-positions.service.js';
import { positionCourseListSchema } from './org-workspace.schemas.js';

/** Stage 28.8: the screen «Должности» (administrator). */
@Controller('org-structure/positions')
@UseGuards(AuthGuard, RolesGuard)
export class OrgPositionsController {
  constructor(private readonly positions: OrgPositionsService) {}

  @Get()
  @Roles(...rolePolicies.positionsRead)
  overview(@Req() request: AuthenticatedRequest) {
    return this.positions.overview(request.currentUser!.organizationId);
  }

  @Put(':id/courses')
  @Roles(...rolePolicies.positionsWrite)
  setCourses(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.positions.setCourses(request.currentUser!.organizationId, id, positionCourseListSchema.parse(body).courseIds);
  }

  @Post(':id/apply')
  @Roles(...rolePolicies.positionsWrite)
  apply(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.positions.apply(request.currentUser!.organizationId, id);
  }
}
