import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies, RequiresConfirmation } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { AdminHomeService } from './admin-home.service.js';
import { BiExportService } from './bi-export.service.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { ProgressReportService } from './progress-report.service.js';
import { ReportLibraryService } from './report-library.service.js';
import { reportLang } from './report-labels.js';
import {
  adminHomeQuerySchema, biDatasetSchema, courseAnalyticsExportQuerySchema, courseAnalyticsQuerySchema, exportReportSchema, progressQuerySchema, reportScheduleSchema,
  reportsSummaryQuerySchema, runReportSchema, saveReportSchema, updateReportScheduleSchema, updateSavedReportSchema,
} from './reports.schemas.js';
import { ReportsService } from './reports.service.js';
import { ShellCountersService } from './shell-counters.service.js';
import { Undoable } from '../undo/public.js';

@Controller('reports')
@UseGuards(AuthGuard, RolesGuard)
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly courseAnalytics: CourseAnalyticsService,
    private readonly progress: ProgressReportService,
    private readonly library: ReportLibraryService,
    private readonly home: AdminHomeService,
    private readonly bi: BiExportService,
    private readonly shellCounters: ShellCountersService,
  ) {}

  /** The library of reports shows the whole organization (users, audit log): it is for administrators even when a custom role opens the route. */
  private admin(request: AuthenticatedRequest) {
    const actor = request.currentUser!;
    if (!actor.roles.includes('admin')) throw new ForbiddenException('Only an administrator can use the report library');
    return actor;
  }

  private lang(request: AuthenticatedRequest, value: unknown) {
    return reportLang(typeof value === 'string' ? value : request.currentUser?.locale);
  }

  @Get('summary')
  @Roles(...rolePolicies.reportsRead)
  getSummary(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const { departmentId, includeDescendants, fieldFilters, groupByField } = reportsSummaryQuerySchema.parse(query);
    return this.reportsService.getSummary(
      request.currentUser!,
      departmentId ? { departmentId, includeDescendants } : undefined,
      ...(fieldFilters || groupByField ? [{ fieldFilters, groupByField }] as const : []),
    );
  }

  @Get('admin-dashboard')
  @Roles(...rolePolicies.adminDashboardRead)
  getAdminDashboard(@Req() request: AuthenticatedRequest) {
    return this.reportsService.getAdminDashboard(request.currentUser!);
  }

  /** Stage 27.13: the data of the home page of an administrator. */
  @Get('admin-home')
  @Roles(...rolePolicies.adminDashboardRead)
  getAdminHome(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.home.home(this.admin(request), adminHomeQuerySchema.parse(query));
  }

  /** Stage 28.1: the red numbers of the sidebar and the storage strip, in one request. */
  @Get('shell-counters')
  @Roles(...rolePolicies.adminDashboardRead)
  getShellCounters(@Req() request: AuthenticatedRequest) {
    return this.shellCounters.counters(this.admin(request).organizationId);
  }

  @Get('system-status')
  @Roles(...rolePolicies.adminDashboardRead)
  getSystemStatus(@Req() request: AuthenticatedRequest) {
    return this.home.systemStatus(this.admin(request));
  }

  @Get('bi/summary')
  @Roles(...rolePolicies.biSummaryRead)
  getBiSummary(@Req() request: AuthenticatedRequest) {
    return this.bi.summary(request.currentUser!);
  }

  @RequiresConfirmation()
  @Get('bi/export/:dataset')
  @Roles(...rolePolicies.adminDashboardRead)
  async exportBi(@Param('dataset') dataset: string, @Query('lang') lang: unknown, @Req() request: AuthenticatedRequest) {
    const actor = this.admin(request);
    return this.bi.dataset(actor, biDatasetSchema.parse(dataset), this.lang(request, lang));
  }

  @Get('bi/access')
  @Roles(...rolePolicies.adminDashboardRead)
  getBiAccess(@Req() request: AuthenticatedRequest) {
    return this.bi.access(this.admin(request));
  }

  @RequiresConfirmation()
  @Post('bi/access/enable')
  @Roles(...rolePolicies.adminDashboardRead)
  enableBiAccess(@Req() request: AuthenticatedRequest) {
    return this.bi.enable(this.admin(request));
  }

  @Post('bi/access/disable')
  @Roles(...rolePolicies.adminDashboardRead)
  disableBiAccess(@Req() request: AuthenticatedRequest) {
    return this.bi.disable(this.admin(request));
  }

  @Get('course-analytics')
  @Roles(...rolePolicies.courseAnalyticsRead)
  getCourseAnalytics(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.courseAnalytics.getCourses(request.currentUser!, courseAnalyticsQuerySchema.parse(query));
  }

  /** PR 475: the current view as CSV/XLSX rows, with the same scope and filters as the reads. */
  @RequiresConfirmation()
  @Get('course-analytics/export')
  @Roles(...rolePolicies.courseAnalyticsRead)
  exportCourseAnalytics(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.courseAnalytics.export(request.currentUser!, courseAnalyticsExportQuerySchema.parse(query));
  }

  @Get('course-analytics/courses/:courseId')
  @Roles(...rolePolicies.courseAnalyticsRead)
  getCourseReport(@Param('courseId', ParseUUIDPipe) courseId: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.courseAnalytics.getCourseReport(request.currentUser!, courseId, courseAnalyticsQuerySchema.parse(query));
  }

  @Get('course-analytics/users/:userId')
  @Roles(...rolePolicies.courseAnalyticsRead)
  getUserReport(@Param('userId', ParseUUIDPipe) userId: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.courseAnalytics.getUserReport(request.currentUser!, userId, courseAnalyticsQuerySchema.parse(query));
  }
  /** Stage 27.12: the analysis of progress by learners, departments, groups, courses or tests. */
  @Get('progress')
  @Roles(...rolePolicies.analyticsRead)
  getProgress(@Query() query: Record<string, unknown>, @Req() request: AuthenticatedRequest) {
    const { lang, ...rest } = query;
    return this.progress.getProgress(request.currentUser!, progressQuerySchema.parse(rest), this.lang(request, lang));
  }

  @Get('library/templates')
  @Roles(...rolePolicies.adminDashboardRead)
  listTemplates(@Query('lang') lang: unknown, @Req() request: AuthenticatedRequest) {
    this.admin(request);
    return { templates: this.library.templates(this.lang(request, lang)) };
  }

  @Post('library/run')
  @Roles(...rolePolicies.adminDashboardRead)
  runReport(@Body() body: unknown, @Query('lang') lang: unknown, @Req() request: AuthenticatedRequest) {
    return this.library.run(this.admin(request), runReportSchema.parse(body), this.lang(request, lang));
  }

  /** «res.export»: the manager may download the analysis of progress (team scope); the other reports stay with the administrator. */
  @Post('library/export')
  @Roles(...rolePolicies.reportsRead)
  @RequiresConfirmation()
  exportReport(@Body() body: unknown, @Query('lang') lang: unknown, @Req() request: AuthenticatedRequest) {
    const input = exportReportSchema.parse(body);
    const actor = input.kind === 'progress' ? request.currentUser! : this.admin(request);
    return this.library.exportReport(actor, input, this.lang(request, lang));
  }

  @Get('library/saved')
  @Roles(...rolePolicies.adminDashboardRead)
  async listSaved(@Req() request: AuthenticatedRequest) {
    return { items: await this.library.listSaved(this.admin(request)) };
  }

  @Post('library/saved')
  @Roles(...rolePolicies.adminDashboardRead)
  createSaved(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.library.createSaved(this.admin(request), saveReportSchema.parse(body));
  }

  @Patch('library/saved/:id')
  @Roles(...rolePolicies.adminDashboardRead)
  updateSaved(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.library.updateSaved(this.admin(request), id, updateSavedReportSchema.parse(body));
  }

  @Undoable('savedReport')
  @Delete('library/saved/:id')
  @Roles(...rolePolicies.adminDashboardRead)
  deleteSaved(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.library.deleteSaved(this.admin(request), id);
  }

  @Get('library/schedules')
  @Roles(...rolePolicies.adminDashboardRead)
  async listSchedules(@Req() request: AuthenticatedRequest) {
    return { items: await this.library.listSchedules(this.admin(request)) };
  }

  @Post('library/schedules')
  @Roles(...rolePolicies.adminDashboardRead)
  createSchedule(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.library.createSchedule(this.admin(request), reportScheduleSchema.parse(body));
  }

  @Patch('library/schedules/:id')
  @Roles(...rolePolicies.adminDashboardRead)
  updateSchedule(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.library.updateSchedule(this.admin(request), id, updateReportScheduleSchema.parse(body));
  }

  @Undoable('reportSchedule')
  @Delete('library/schedules/:id')
  @Roles(...rolePolicies.adminDashboardRead)
  deleteSchedule(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.library.deleteSchedule(this.admin(request), id);
  }

  @Post('library/schedules/:id/run')
  @Roles(...rolePolicies.adminDashboardRead)
  runSchedule(@Param('id', ParseUUIDPipe) id: string, @Query('lang') lang: unknown, @Req() request: AuthenticatedRequest) {
    return this.library.runScheduleNow(this.admin(request), id, this.lang(request, lang));
  }

  @Get('library/history')
  @Roles(...rolePolicies.adminDashboardRead)
  async history(@Req() request: AuthenticatedRequest) {
    return { items: await this.library.history(this.admin(request)) };
  }
}
