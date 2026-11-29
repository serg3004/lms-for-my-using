import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { LongreadAssignmentsService, longreadAssignmentInput, longreadLinkInput } from './longread-assignments.service.js';

/**
 * PR 552: giving a longread to people, "my materials" and the link. Registered before `LongreadEntityController`, so
 * `standalone/mine` is not taken for a longread id.
 */
@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadAssignmentsController {
  constructor(private readonly assignments: LongreadAssignmentsService) {}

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
}
