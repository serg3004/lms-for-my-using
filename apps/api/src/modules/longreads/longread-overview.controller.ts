import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { createDashboardSchema, LongreadOverviewService, overviewQuerySchema, updateDashboardSchema } from './longread-overview.service.js';
import { Undoable } from '../undo/public.js';

/** Stage 27.16: the analytics page of the longread library (all longreads or one) and the dashboards of a person. */
@Controller('longread-analytics')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadOverviewController {
  constructor(private readonly overview: LongreadOverviewService) {}

  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  getOverview(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.overview.overview(request.currentUser!, overviewQuerySchema.parse(query));
  }

  @Get('dashboards')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  listDashboards(@Req() request: AuthenticatedRequest) {
    return this.overview.listDashboards(request.currentUser!);
  }

  @Post('dashboards')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  createDashboard(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.overview.createDashboard(request.currentUser!, createDashboardSchema.parse(body));
  }

  @Patch('dashboards/:id')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  updateDashboard(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.overview.updateDashboard(request.currentUser!, id, updateDashboardSchema.parse(body));
  }

  @Undoable('longreadDashboard')
  @Delete('dashboards/:id')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  deleteDashboard(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.overview.deleteDashboard(request.currentUser!, id);
  }
}
