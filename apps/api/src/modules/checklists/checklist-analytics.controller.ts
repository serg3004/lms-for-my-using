import { ApiTags } from '@nestjs/swagger';
import { BadRequestException, Body, Controller, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, RequiresConfirmation } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistWorkplaceSettingsService } from './checklist-workplace-settings.service.js';
import { ChecklistsService } from './checklists.service.js';
import { ObjectAccessGuard, ObjectAccessScope } from '../object-access/public.js';
import { checklistAnalyticsQuerySchema, checklistManagerAnalyticsExportQuerySchema, checklistManagerAnalyticsQuerySchema, checklistSheetAnalyticsQuerySchema, checklistAnalyticsFilterSetSchema, checklistAnalyticsDashboardLayoutSchema, checklistAnalyticsSliceQuerySchema, checklistAnalyticsEmployeesQuerySchema, checklistItemAnalyticsQuerySchema, checklistAnalyticsExportQuerySchema } from './checklists.schemas.js';

/** Analytics of sheets, sessions and managers. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistAnalyticsController {
  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly reviewAccess: ChecklistReviewAccessService,
    private readonly workplaceSettings: ChecklistWorkplaceSettingsService,
  ) {}

  @Get('checklists/analytics')
  @Roles(...rolePolicies.checklistReviewWrite)
  async getAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.reviewQueueScope(user);
    return this.checklistsService.getAnalytics(user.organizationId, checklistAnalyticsQuerySchema.parse(rawQuery), scope);
  }

  /** PR 459: the sheets the viewer may pick in the Analytics tab. */
  @Get('checklists/analytics/sheets')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsSheets(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistSheetAnalyticsQuerySchema.pick({ from: true, to: true }).parse(rawQuery);
    return this.checklistsService.listAnalyticsSheets(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), query);
  }

  /** PR 459: metrics over several sheets (completion, scale levels, answered/left, plan/fact, queue). */
  @Get('checklists/analytics/overview')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getSheetAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getSheetAnalytics(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistSheetAnalyticsQuerySchema.parse(rawQuery));
  }

  /** PR 518: the filters of the Analytics tab (the viewer's own set and the organization default). */
  @Get('checklists/analytics/filter-set')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getAnalyticsFilterSet(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsFilterSet(user.organizationId, user.id);
  }

  @Put('checklists/analytics/filter-set')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async saveAnalyticsFilterSet(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.saveAnalyticsFilterSet(user.organizationId, user, checklistAnalyticsFilterSetSchema.parse(body));
  }

  /** PR 520: the finished results behind a pie sector or a heat map cell. */
  @Get('checklists/analytics/sessions')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsSlice(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsSlice(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistAnalyticsSliceQuerySchema.parse(rawQuery));
  }

  /** PR 521: the finished checks that have a place (the map card). */
  @Get('checklists/analytics/places')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsPlaces(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsPlaces(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistSheetAnalyticsQuerySchema.parse(rawQuery));
  }

  /** PR 520: the dashboard widgets (the viewer's own layout and the organization default). */
  @Get('checklists/analytics/dashboard-layout')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getAnalyticsDashboardLayout(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsDashboardLayout(user.organizationId, user.id);
  }

  @Put('checklists/analytics/dashboard-layout')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async saveAnalyticsDashboardLayout(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.saveAnalyticsDashboardLayout(user.organizationId, user, checklistAnalyticsDashboardLayoutSchema.parse(body));
  }

  /** PR 518: employees of the viewer's scope for the employee filter. */
  @Get('checklists/analytics/employees')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsEmployees(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistAnalyticsEmployeesQuerySchema.parse(rawQuery);
    return this.checklistsService.listAnalyticsEmployees(user.organizationId, await this.reviewAccess.participantLearnerScope(user), query.search);
  }

  /** PR 463: the current view of the Analytics tab as CSV/XLSX (declared before `checklists/:id/...` so `analytics` is never read as an id). */
  @RequiresConfirmation() @Get('checklists/analytics/export')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async exportAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.exportAnalytics(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistAnalyticsExportQuerySchema.parse(rawQuery));
  }

  /** PR 460: one sheet by criteria, groups, feedback fields or notes. */
  @Get('checklists/:id/analytics/items')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getItemAnalytics(@Param('id') id: string, @Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new BadRequestException('Invalid checklist id');
    const user = request.currentUser!;
    return this.checklistsService.getItemAnalytics(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), id, checklistItemAnalyticsQuerySchema.parse(rawQuery));
  }

  @Get('checklists/manager-analytics')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getManagerAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const [scope, settings] = await Promise.all([
      this.reviewAccess.participantLearnerScope(user),
      this.workplaceSettings.getSettings(user.organizationId),
    ]);
    return this.checklistsService.getManagerAnalytics(
      user.organizationId,
      checklistManagerAnalyticsQuerySchema.parse(rawQuery),
      scope,
      { high: settings.highPerformanceThreshold, low: settings.lowThreshold },
      user.roles,
    );
  }

  @RequiresConfirmation() @Get('checklists/manager-analytics/export')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async exportManagerAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const [scope, settings] = await Promise.all([
      this.reviewAccess.participantLearnerScope(user),
      this.workplaceSettings.getSettings(user.organizationId),
    ]);
    return this.checklistsService.exportManagerAnalytics(
      user.organizationId,
      checklistManagerAnalyticsExportQuerySchema.parse(rawQuery),
      scope,
      { high: settings.highPerformanceThreshold, low: settings.lowThreshold },
      { id: user.id, locale: user.locale },
      user.roles,
    );
  }
}
