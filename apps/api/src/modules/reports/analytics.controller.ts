import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { builderConfigSchema, builderQuerySchema, dashboardsSchema, saveBuilderSchema } from './analytics.schemas.js';
import { AnalyticsOverviewService } from './analytics-overview.service.js';
import { AnalyticsService } from './analytics.service.js';
import { analyticsOverviewQuerySchema } from './reports.schemas.js';
import { Undoable } from '../undo/public.js';

/** Stage 28.6: the numbers and dashboards of the analytics page and the report builder. */
@Controller('reports')
@UseGuards(AuthGuard, RolesGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService, private readonly numbers: AnalyticsOverviewService) {}

  @Get('analytics-overview')
  @Roles(...rolePolicies.analyticsRead)
  getAnalyticsOverview(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.numbers.overview(request.currentUser!, analyticsOverviewQuerySchema.parse(query));
  }

  @Get('dashboards')
  @Roles(...rolePolicies.analyticsRead)
  getDashboards(@Req() request: AuthenticatedRequest) {
    return this.analytics.getDashboards(request.currentUser!);
  }

  @Put('dashboards')
  @Roles(...rolePolicies.analyticsRead)
  saveDashboards(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.analytics.saveDashboards(request.currentUser!, dashboardsSchema.parse(body));
  }

  @Post('builder')
  @Roles(...rolePolicies.courseAnalyticsRead)
  build(@Body() body: unknown, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.analytics.build(request.currentUser!, builderConfigSchema.parse(body), builderQuerySchema.parse(query).lang);
  }

  @Get('builder/saved')
  @Roles(...rolePolicies.courseAnalyticsRead)
  async listSaved(@Req() request: AuthenticatedRequest) {
    return { items: await this.analytics.listSaved(request.currentUser!) };
  }

  @Post('builder/saved')
  @Roles(...rolePolicies.courseAnalyticsRead)
  createSaved(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.analytics.createSaved(request.currentUser!, saveBuilderSchema.parse(body));
  }

  @Undoable('savedReport')
  @Delete('builder/saved/:id')
  @Roles(...rolePolicies.courseAnalyticsRead)
  deleteSaved(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.analytics.deleteSaved(request.currentUser!, id);
  }
}
