import { ApiTags } from '@nestjs/swagger';
import { presentLearnerInstance } from './checklist-learner-result.js';
import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Delete, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistsService } from './checklists.service.js';
import { assignChecklistSchema, assignChecklistReviewerSchema, transferChecklistInstanceSchema, bulkAssignChecklistSchema, deleteChecklistResultSchema, reviewChecklistItemResultSchema, checklistQueueQuerySchema } from './checklists.schemas.js';
import { type PdfDownloadResponse } from './checklist-http.js';
import { Undoable } from '../undo/public.js';

/** Assigned checks: giving out, lists, review, hand-over and report. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistInstancesController {
  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly reviewAccess: ChecklistReviewAccessService,
  ) {}

  // PR 367: administrator-only deletion of finished results (soft, with a reason) and their restore.
  @Get('checklist-instances/deleted-results')
  @Roles(...rolePolicies.checklistResultsDelete)
  async listDeletedResults(@Req() request: AuthenticatedRequest) {
    return { items: await this.checklistsService.listDeletedResults(request.currentUser!.organizationId) };
  }

  @Undoable('checklistResult') @Delete('checklist-instances/:id/result')
  @Roles(...rolePolicies.checklistResultsDelete)
  async deleteResult(@Param('id') instanceId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.deleteResult(instanceId, user.organizationId, deleteChecklistResultSchema.parse(body).reason, user.id);
  }

  @Post('checklist-instances/:id/result/restore')
  @Roles(...rolePolicies.checklistResultsDelete)
  async restoreResult(@Param('id') instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.restoreResult(instanceId, user.organizationId, user.id);
  }

  // ---- Assignment / instances ----
  @Post('checklists/:checklistId/instances')
  @Roles(...rolePolicies.checklistInstancesCreate)
  assignChecklist(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = assignChecklistSchema.parse(body);
    return this.checklistsService.assignChecklist(checklistId, request.currentUser!.organizationId, input, request.currentUser!.id);
  }

  @Post('checklists/:checklistId/instances/bulk')
  @Roles(...rolePolicies.checklistInstancesCreate)
  bulkAssignChecklist(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = bulkAssignChecklistSchema.parse(body);
    const actor = request.currentUser!;
    return this.checklistsService.bulkAssignChecklist(checklistId, actor.organizationId, input, actor.id, actor.roles);
  }

  @Get('checklists/:checklistId/instances')
  @Roles(...rolePolicies.checklistsRead)
  listInstancesForChecklist(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.listInstancesForChecklist(checklistId, request.currentUser!.organizationId);
  }

  @Get('checklist-instances/mine')
  @Roles(...rolePolicies.checklistInstancesRead)
  async listMyInstances(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return (await this.checklistsService.listMyInstances(user.id, user.organizationId)).map((instance) => presentLearnerInstance(instance, !isLearnerOnly(user.roles)));
  }

  // PR 477: checks the user handed to colleagues and that are still open ("Handed over" in the list of their own checks).
  @Get('checklist-instances/transferred-from-me')
  @Roles(...rolePolicies.checklistInstancesRead)
  async listTransferredAway(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.listTransferredAway(user.id, user.organizationId);
  }

  @Get('checklist-instances/pending-review')
  @Roles(...rolePolicies.checklistReviewWrite)
  async listPendingReview(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.reviewQueueScope(user);
    return this.checklistsService.listPendingReview(user.organizationId, scope);
  }

  @Get('checklist-instances/review-queue')
  @Roles(...rolePolicies.checklistReviewWrite)
  async searchReviewQueue(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistQueueQuerySchema.parse(rawQuery);
    const scope = await this.reviewAccess.reviewQueueScope(user);
    return this.checklistsService.searchReviewQueue(user.organizationId, user.id, query, scope);
  }

  @Patch('checklist-instances/:id/reviewer')
  @Roles(...rolePolicies.checklistReviewWrite)
  async assignReviewer(@Param('id') instanceId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    const { reviewerId } = assignChecklistReviewerSchema.parse(body);
    return this.checklistsService.assignReviewer(instanceId, user.organizationId, reviewerId, user.id);
  }

  @Get('checklist-instances/:id/events')
  @Roles(...rolePolicies.checklistInstancesRead)
  async listEvents(@Param('id') instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    if (!isLearnerOnly(user.roles)) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    else {
      const instance = await this.checklistsService.getInstance(instanceId, user.organizationId);
      if (instance.userId !== user.id) throw new ForbiddenException('You can only view your own checklist assignment');
    }
    return this.checklistsService.listEvents(instanceId, user.organizationId);
  }

  // PR 477: who handed the check to whom and when; the same access as the events of the check.
  @Get('checklist-instances/:id/transfers')
  @Roles(...rolePolicies.checklistInstancesRead)
  async listTransferHistory(@Param('id', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    if (!isLearnerOnly(user.roles)) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    else {
      const instance = await this.checklistsService.getInstance(instanceId, user.organizationId);
      if (instance.userId !== user.id) throw new ForbiddenException('You can only view your own checklist assignment');
    }
    return this.checklistsService.listTransferHistory(instanceId, user.organizationId);
  }

  // PR 478: the filled-in sheet of a self-filled check as a report; access as for the check itself.
  private async instanceReportViewer(instanceId: string, user: NonNullable<AuthenticatedRequest['currentUser']>) {
    const learnerOnly = isLearnerOnly(user.roles);
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (learnerOnly && !isObserver) {
      const instance = await this.checklistsService.getInstance(instanceId, user.organizationId);
      if (instance.userId !== user.id) throw new ForbiddenException('You can only view your own checklist assignment');
    }
    if (!learnerOnly && !isObserver) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return { id: user.id, organizationId: user.organizationId, locale: user.locale, privileged: isObserver || !learnerOnly };
  }

  @Get('checklist-instances/:id/report')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getInstanceReport(@Param('id', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getInstanceReport(instanceId, await this.instanceReportViewer(instanceId, user));
  }

  @Get('checklist-instances/:id/report.pdf')
  @Roles(...rolePolicies.checklistInstancesRead)
  async downloadInstanceReportPdf(@Param('id', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest, @Res() response: PdfDownloadResponse) {
    const user = request.currentUser!;
    const { filename, pdf } = await this.checklistsService.getInstanceReportPdf(instanceId, await this.instanceReportViewer(instanceId, user));
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(pdf.length),
      'Cache-Control': 'private, no-store',
    });
    response.send(pdf);
  }

  @Get('checklist-instances/:id')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getInstance(@Param('id') instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    const instance = await this.checklistsService.getInstance(instanceId, user.organizationId);
    if (instance.userId !== user.id && isLearnerOnly(user.roles) && !isObserver) {
      throw new ForbiddenException('You can only view your own checklist assignment');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }

    return presentLearnerInstance(instance, isObserver || !isLearnerOnly(user.roles));
  }

  // PR 477: hand an unfinished self-filled check over to a colleague. Who may: the executor, an administrator, a manager of the executor's team.
  @Get('checklist-instances/:instanceId/transfer-candidates')
  @Roles(...rolePolicies.checklistItemResultsWrite)
  async transferCandidates(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.assertMayHandOver(user, instanceId);
    return this.checklistsService.transferInstanceCandidates(instanceId, user);
  }

  @Post('checklist-instances/:instanceId/transfer')
  @Roles(...rolePolicies.checklistItemResultsWrite)
  async transferInstance(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const input = transferChecklistInstanceSchema.parse(body);
    await this.assertMayHandOver(user, instanceId);
    return this.checklistsService.transferInstance(instanceId, user, input);
  }

  // A manager reaches only their team (the same scope as the review queue); everyone else must be the executor or an administrator, which the service checks.
  private async assertMayHandOver(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string) {
    if (!user.roles.includes('admin') && user.roles.includes('manager')) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
  }

  // PR 406б: the explicit "Finish the check" of a self-filled sheet (a session is completed through its own route).
  @Post('checklist-instances/:instanceId/finish')
  @Roles(...rolePolicies.checklistItemResultsWrite)
  async finishInstance(@Param('instanceId') instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const isPrivileged = !isLearnerOnly(user.roles);
    if (isPrivileged) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return presentLearnerInstance(await this.checklistsService.finishInstance(instanceId, user.organizationId, user.id, isPrivileged), isPrivileged);
  }

  @Post('checklist-instances/:instanceId/items/:itemId/review')
  @Roles(...rolePolicies.checklistReviewWrite)
  async reviewItemResult(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = reviewChecklistItemResultSchema.parse(body);
    const user = request.currentUser!;
    await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return this.checklistsService.reviewItemResult(instanceId, itemId, user.organizationId, user.id, input);
  }
}
