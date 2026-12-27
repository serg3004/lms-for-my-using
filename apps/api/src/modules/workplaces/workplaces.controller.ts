import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { createWorkplaceSchema, geoMapQuerySchema, geoRulesSchema, resolveParamSchema, updateWorkplaceSchema } from './workplaces.schemas.js';
import { WorkplacesService } from './workplaces.service.js';
import { Undoable } from '../undo/public.js';

/** Stage 27.18: QR codes of workplaces (the administrator edits, any signed-in employee scans), the check map and its rules (the administrator edits them). */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class WorkplacesController {
  constructor(private readonly workplaces: WorkplacesService) {}

  @Get('workplaces')
  @Roles(...rolePolicies.workplacesRead)
  async list(@Req() request: AuthenticatedRequest) {
    return { items: await this.workplaces.list(request.currentUser!.organizationId) };
  }

  @Post('workplaces')
  @Roles(...rolePolicies.workplacesManage)
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.workplaces.create(request.currentUser!.organizationId, request.currentUser!.id, createWorkplaceSchema.parse(body));
  }

  /** Stage 28.6: «Карта проверок» is read by everyone who reads the checklist analytics, each within their own scope. */
  @Get('workplaces/geo-map')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  geoMap(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.workplaces.geoMap(user.organizationId, user.id, geoMapQuerySchema.parse(query).days, user);
  }

  @Get('workplaces/geo-rules')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  getGeoRules(@Req() request: AuthenticatedRequest) {
    return this.workplaces.getGeoRules(request.currentUser!.organizationId);
  }

  @Put('workplaces/geo-rules')
  @Roles(...rolePolicies.workplacesManage)
  setGeoRules(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.workplaces.setGeoRules(request.currentUser!.organizationId, request.currentUser!.id, geoRulesSchema.parse(body));
  }

  @Get('workplaces/resolve/:token')
  @Roles(...rolePolicies.workplacesResolve)
  resolve(@Param() params: unknown, @Req() request: AuthenticatedRequest) {
    return this.workplaces.resolve(request.currentUser!.organizationId, resolveParamSchema.parse(params).token);
  }

  @Patch('workplaces/:id')
  @Roles(...rolePolicies.workplacesManage)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.workplaces.update(request.currentUser!.organizationId, request.currentUser!.id, id, updateWorkplaceSchema.parse(body));
  }

  @Undoable('workplace')
  @Delete('workplaces/:id')
  @HttpCode(204)
  @Roles(...rolePolicies.workplacesManage)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    await this.workplaces.remove(request.currentUser!.organizationId, request.currentUser!.id, id);
  }
}
