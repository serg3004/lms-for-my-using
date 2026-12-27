import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { Undoable } from '../undo/public.js';
import { OrgDepartmentService } from './org-department.service.js';
import { OrgLinesService } from './org-lines.service.js';
import { OrgOverviewService } from './org-overview.service.js';
import { OrgSyncService } from './org-sync.service.js';
import { OrgTransfersService } from './org-transfers.service.js';
import { headSchema, seeBelowSchema, structureLinesSchema, syncSettingsSchema, teamMemberSchema, transferSchema } from './org-workspace.schemas.js';

const place = (departmentId: string, request: AuthenticatedRequest) =>
  ({ organizationId: request.currentUser!.organizationId, departmentId, actorId: request.currentUser!.id });

/** Stage 28.8: the screen «Организационная структура» (administrator). */
@Controller('org-structure')
@UseGuards(AuthGuard, RolesGuard)
export class OrgWorkspaceController {
  constructor(
    private readonly overviewService: OrgOverviewService,
    private readonly departments: OrgDepartmentService,
    private readonly transfers: OrgTransfersService,
    private readonly syncService: OrgSyncService,
    private readonly lines: OrgLinesService,
  ) {}

  @Get('overview')
  @Roles(...rolePolicies.departmentsRead)
  overview(@Req() request: AuthenticatedRequest) {
    return this.overviewService.overview(request.currentUser!);
  }

  @Put('departments/:id/head')
  @Roles(...rolePolicies.departmentsWrite)
  setHead(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.departments.setHead(place(id, request), headSchema.parse(body).userId);
  }

  @Patch('departments/:id/see-below')
  @Roles(...rolePolicies.departmentsWrite)
  setSeeBelow(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.departments.setSeeBelow(place(id, request), seeBelowSchema.parse(body).seeBelow);
  }

  @Post('departments/:id/team')
  @Roles(...rolePolicies.departmentsWrite)
  addTeamMember(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { userId, role } = teamMemberSchema.parse(body);
    return this.departments.addTeamMember(place(id, request), userId, role);
  }

  @Undoable('departmentTeamMember')
  @Delete('team-members/:id')
  @Roles(...rolePolicies.departmentsWrite)
  removeTeamMember(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.departments.removeTeamMember(request.currentUser!.organizationId, id);
  }

  @Undoable('departmentDissolve')
  @Post('departments/:id/dissolve')
  @Roles(...rolePolicies.departmentsWrite)
  dissolve(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.departments.dissolve(place(id, request));
  }

  @Get('transfers')
  @Roles(...rolePolicies.departmentsRead)
  history(@Req() request: AuthenticatedRequest) {
    return this.transfers.history(request.currentUser!.organizationId);
  }

  @Post('transfers')
  @Roles(...rolePolicies.departmentsWrite)
  transfer(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transfers.transfer(request.currentUser!.organizationId, request.currentUser!.id, transferSchema.parse(body));
  }

  @Get('sync')
  @Roles(...rolePolicies.departmentsRead)
  syncSettings(@Req() request: AuthenticatedRequest) {
    return this.syncService.get(request.currentUser!.organizationId);
  }

  @Put('sync')
  @Roles(...rolePolicies.departmentsWrite)
  saveSync(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.syncService.save(request.currentUser!.organizationId, syncSettingsSchema.parse(body));
  }

  @Post('sync/check')
  @Roles(...rolePolicies.departmentsWrite)
  checkSync(@Req() request: AuthenticatedRequest) {
    return this.syncService.check(request.currentUser!.organizationId);
  }

  @Post('lines')
  @Roles(...rolePolicies.departmentsWrite)
  importLines(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { text, apply } = structureLinesSchema.parse(body);
    return this.lines.run(request.currentUser!.organizationId, request.currentUser!.id, text, apply);
  }
}
