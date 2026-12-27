import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { ChecklistSelfPlaceService } from './checklist-self-place.service.js';
import { submitChecklistLocationCaptureSchema } from './checklists.schemas.js';

/** Stage 28.7: the place of a check a person fills in alone, asked before it is finished; only the executor records it. */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistSelfController {
  constructor(private readonly selfPlace: ChecklistSelfPlaceService) {}

  @Get('checklist-instances/:instanceId/place')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  selfCheckPlace(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    return this.selfPlace.rules(request.currentUser!, instanceId);
  }

  @Post('checklist-instances/:instanceId/place')
  @Roles(...rolePolicies.checklistItemResultsWrite)
  recordSelfCheckPlace(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.selfPlace.record(request.currentUser!, instanceId, submitChecklistLocationCaptureSchema.parse(body));
  }
}
