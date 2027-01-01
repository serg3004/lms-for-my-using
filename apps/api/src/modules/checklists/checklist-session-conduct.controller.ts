import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistSessionService } from './checklist-session.service.js';
import type { ChecklistSessionAction } from './checklist-session.service.js';
import { NeedsWorkplaceChecks } from './checklist-workplace-switch.js';
import { checklistLocationCapturePointSchema, checklistSessionTransitionSchema, submitChecklistLocationCaptureSchema, submitChecklistSessionFeedbackSchema, submitChecklistSessionContextSchema, recalculateChecklistScoreSchema, markChecklistSessionObserverUnavailableSchema } from './checklists.schemas.js';

/** Running an observed check. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistSessionConductController {
  constructor(
    private readonly reviewAccess: ChecklistReviewAccessService,
    private readonly sessions: ChecklistSessionService,
  ) {}

  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/start')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionStart(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('start', sessionId, body, request);
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/pause')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionPause(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('pause', sessionId, body, request);
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/resume')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionResume(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('resume', sessionId, body, request);
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/complete')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionComplete(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('complete', sessionId, body, request);
  }

  @Post('checklist-sessions/:id/cancel')
  @Roles(...rolePolicies.checklistSessionsManage)
  transitionCancel(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('cancel', sessionId, body, request);
  }

  // Observer unavailable is own-only for every role; reassignment keeps checklistSessionsManage.
  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/observer-unavailable')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async markObserverUnavailable(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = markChecklistSessionObserverUnavailableSchema.parse(body);
    const user = request.currentUser!;
    // Action-specific scope, not the read-oriented sessionScope() -- see observerActionScope()'s
    // own doc comment for why a manager+instructor dual-role caller must not get the union here.
    const scope = this.reviewAccess.observerActionScope(user);
    return this.sessions.markObserverUnavailable(sessionId, user.organizationId, input.reason, input.version, user.id, scope);
  }

  // ---- Structured feedback (PR 297 observer conduct screen) ----
  @NeedsWorkplaceChecks() @Patch('checklist-sessions/:id/feedback')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async submitFeedback(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = submitChecklistSessionFeedbackSchema.parse(body);
    const user = request.currentUser!;
    const scope = this.reviewAccess.observerActionScope(user);
    return this.sessions.submitFeedback(sessionId, user.organizationId, input, user.id, scope);
  }

  @NeedsWorkplaceChecks() @Patch('checklist-sessions/:id/context')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async submitContext(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = submitChecklistSessionContextSchema.parse(body);
    const user = request.currentUser!;
    const scope = this.reviewAccess.observerActionScope(user);
    return this.sessions.submitContext(sessionId, user.organizationId, input, scope, user.id);
  }

  // ---- Geolocation capture (PR 290) ----
  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/location/:point')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async captureLocation(
    @Param('id') sessionId: string,
    @Param('point') point: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const capturePoint = checklistLocationCapturePointSchema.parse(point);
    const input = submitChecklistLocationCaptureSchema.parse(body);
    const user = request.currentUser!;
    const isAdmin = user.roles.includes('admin');
    // Only an admin may capture for another observer (with a reason, PR 361); everyone else is pinned.
    const scope = isAdmin ? await this.reviewAccess.sessionScope(user) : this.reviewAccess.observerActionScope(user);
    return this.sessions.captureLocation(sessionId, user.organizationId, capturePoint, input, user.id, scope, isAdmin);
  }

  @Get('checklist-sessions/:id/location')
  @Roles(...rolePolicies.checklistSessionsRead)
  async listLocationCaptures(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionScope(user);
    return this.sessions.listLocationCaptures(sessionId, user.organizationId, scope, user.id, user.roles.includes('admin'));
  }

  // ---- PR 300: admin session report — auditable score recalculation ----
  @Post('checklist-sessions/:id/recalculate')
  @Roles(...rolePolicies.checklistScoreRecalculate)
  async recalculateScore(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = recalculateChecklistScoreSchema.parse(body);
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionScope(user);
    return this.sessions.recalculateScore(sessionId, user.organizationId, input.reason, user.id, scope, input.idempotencyKey, input.formula);
  }

  private async transitionSession(
    action: ChecklistSessionAction,
    sessionId: string,
    body: unknown,
    request: AuthenticatedRequest,
  ) {
    const { version, idempotencyKey } = checklistSessionTransitionSchema.parse(body);
    const user = request.currentUser!;
    // Cancellation is a scheduler action; conduct never inherits manager-team read access.
    const scope = action === 'cancel'
      ? await this.reviewAccess.sessionManagementScope(user)
      : this.reviewAccess.observerActionScope(user);
    return this.sessions.transition(sessionId, user.organizationId, action, version, user.id, scope, idempotencyKey);
  }
}
