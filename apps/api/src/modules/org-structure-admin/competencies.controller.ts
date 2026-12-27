import { Body, Controller, Delete, Get, Param, Post, Put, Patch, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { CompetenciesService, competencyBodySchema, competencyLevelSchema } from './competencies.service.js';
import { createSnapshotSchema, OrgSnapshotsService } from './org-snapshots.service.js';
import { Undoable } from '../undo/public.js';

/** Stage 27.8: competencies with a required level per position, and saved snapshots of the department tree. */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class OrgInsightsController {
  constructor(
    private readonly competencies: CompetenciesService,
    private readonly snapshots: OrgSnapshotsService,
  ) {}

  @Get('competencies')
  @Roles(...rolePolicies.positionsRead)
  overview(@Req() request: AuthenticatedRequest) {
    return this.competencies.overview(request.currentUser!.organizationId);
  }

  @Get('competencies/gaps')
  @Roles(...rolePolicies.positionsRead)
  gaps(@Req() request: AuthenticatedRequest) {
    return this.competencies.gaps(request.currentUser!.organizationId);
  }

  @Post('competencies/gaps/:userId/assign')
  @Roles(...rolePolicies.positionsWrite)
  fillGaps(@Param('userId') userId: string, @Req() request: AuthenticatedRequest) {
    return this.competencies.fillGaps(request.currentUser!.organizationId, userId, request.currentUser!.id);
  }

  @Post('competencies')
  @Roles(...rolePolicies.positionsWrite)
  createCompetency(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.competencies.create(request.currentUser!.organizationId, competencyBodySchema.parse(body), request.currentUser!.id);
  }

  @Patch('competencies/:id')
  @Roles(...rolePolicies.positionsWrite)
  updateCompetency(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.competencies.update(request.currentUser!.organizationId, id, competencyBodySchema.parse(body), request.currentUser!.id);
  }

  @Undoable('competency')
  @Delete('competencies/:id')
  @Roles(...rolePolicies.positionsWrite)
  deleteCompetency(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.competencies.remove(request.currentUser!.organizationId, id, request.currentUser!.id);
  }

  @Put('competencies/:id/positions/:positionId')
  @Roles(...rolePolicies.positionsWrite)
  setRequirement(@Param('id') id: string, @Param('positionId') positionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.competencies.setRequirement(request.currentUser!.organizationId, id, positionId, competencyLevelSchema.parse(body).level, request.currentUser!.id);
  }

  @Get('org-structure/snapshots')
  @Roles(...rolePolicies.departmentsRead)
  listSnapshots(@Req() request: AuthenticatedRequest) {
    return this.snapshots.list(request.currentUser!.organizationId);
  }

  @Post('org-structure/snapshots')
  @Roles(...rolePolicies.departmentsWrite)
  createSnapshot(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.snapshots.create(user.organizationId, user.id, createSnapshotSchema.parse(body).name);
  }

  @Get('org-structure/snapshots/:id')
  @Roles(...rolePolicies.departmentsRead)
  getSnapshot(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.snapshots.get(request.currentUser!.organizationId, id);
  }

  @Undoable('orgSnapshot')
  @Delete('org-structure/snapshots/:id')
  @Roles(...rolePolicies.departmentsWrite)
  deleteSnapshot(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.snapshots.remove(request.currentUser!.organizationId, id, request.currentUser!.id);
  }
}
