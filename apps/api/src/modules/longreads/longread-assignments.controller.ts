import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Query, Req, StreamableFile, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies, RequiresConfirmation } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { LongreadAnalyticsService, analyticsExportSchema, analyticsQuerySchema } from './longread-analytics.service.js';
import { LongreadAssignmentsService, longreadAssignmentInput, longreadLinkInput } from './longread-assignments.service.js';

/**
 * PR 552: giving a longread to people, "my materials" and the link. Registered before `LongreadEntityController`, so
 * `standalone/mine` is not taken for a longread id.
 */
@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadAssignmentsController {
  constructor(private readonly assignments: LongreadAssignmentsService, private readonly analytics: LongreadAnalyticsService) {}

  @Get('standalone/mine')
  @Roles(...rolePolicies.lessonsRead)
  mine(@Req() req: AuthenticatedRequest) {
    const { id, organizationId } = req.currentUser!;
    return this.assignments.listMine(organizationId, id);
  }

  @Get('standalone/assignable')
  @Roles(...rolePolicies.usersUpdate)
  assignable(@Req() req: AuthenticatedRequest) {
    return this.assignments.listAssignable(req.currentUser!.organizationId);
  }

  @Get(':id/standalone/access')
  @Roles(...rolePolicies.lessonsRead)
  access(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.assignments.access(id, req.currentUser!);
  }

  @Get(':id/assignments')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  listAssigned(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.assignments.listAssigned(id, req.currentUser!);
  }

  @Post(':id/assignments')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.assignments.assign(id, req.currentUser!, longreadAssignmentInput.parse(body));
  }

  @Post(':id/link')
  @Roles(...rolePolicies.lessonsCreate)
  renewLink(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.assignments.setLink(id, req.currentUser!, true);
  }

  @Delete(':id/link')
  @Roles(...rolePolicies.lessonsCreate)
  revokeLink(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.assignments.setLink(id, req.currentUser!, false);
  }

  @Post(':id/link/open')
  @Roles(...rolePolicies.lessonsRead)
  openLink(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { id: userId, organizationId } = req.currentUser!;
    return this.assignments.openLink(id, organizationId, userId, longreadLinkInput.parse(body).token);
  }

  /** PR 553: analytics of the longread by the place it is read in; a manager sees only their team, an instructor only their courses. */
  @Get(':id/analytics')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  getAnalytics(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    return this.analytics.analytics(id, req.currentUser!, analyticsQuerySchema.parse(query));
  }

  @RequiresConfirmation()
  @Get(':id/analytics/export')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.lessonsCreate, ...rolePolicies.usersUpdate)
  async exportAnalytics(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    const { place, locale, language } = analyticsExportSchema.parse(query);
    const { file } = await this.analytics.exportXlsx(id, req.currentUser!, place, locale, language);
    return new StreamableFile(file, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: 'attachment; filename="longread-analytics.xlsx"' });
  }
}
