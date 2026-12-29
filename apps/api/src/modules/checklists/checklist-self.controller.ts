import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, isLearnerOnly, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { presentLearnerInstance } from './checklist-learner-result.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistSelfPlaceService } from './checklist-self-place.service.js';
import { ChecklistsService } from './checklists.service.js';
import { signChecklistInstanceSchema, submitChecklistLocationCaptureSchema } from './checklists.schemas.js';

/**
 * What is taken right before a check is finished: the place of a self-filled one (stage 28.7, only the executor records it)
 * and the signature of the checked person (plan 28.11, 9), taken by whoever may fill the sheet.
 */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistSelfController {
  constructor(
    private readonly selfPlace: ChecklistSelfPlaceService,
    private readonly checklists: ChecklistsService,
    private readonly reviewAccess: ChecklistReviewAccessService,
  ) {}

  @Post('checklist-instances/:instanceId/signature')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async signInstance(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = signChecklistInstanceSchema.parse(body);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) throw new NotFoundException('Checklist assignment not found');
    const isPrivileged = !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return presentLearnerInstance(await this.checklists.signInstance(instanceId, user.organizationId, user.id, isPrivileged || isObserver, input), isPrivileged || isObserver);
  }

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
