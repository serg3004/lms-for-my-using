import { ApiTags } from '@nestjs/swagger';
import { presentLearnerReport, withoutLearnerPoints } from './checklist-learner-result.js';
import { MAX_SESSION_IMPORT_BYTES, type SessionImportFile } from './checklist-session-import.js';
import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Delete, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard, RequiresConfirmation } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistSessionService } from './checklist-session.service.js';
import type { ChecklistSessionViewerContext } from './checklist-session.service.js';
import { ChecklistWorkplaceSettingsService } from './checklist-workplace-settings.service.js';
import { NeedsWorkplaceChecks } from './checklist-workplace-switch.js';
import { ChecklistsService } from './checklists.service.js';
import { bulkCreateChecklistSessionSchema, importChecklistSessionsSchema, checklistSessionParticipantsQuerySchema, createChecklistSessionSchema, checklistSessionQuerySchema, checklistSessionSummaryQuerySchema, sendChecklistSessionMessageSchema, updateChecklistSessionSchema } from './checklists.schemas.js';
import { type PdfDownloadResponse } from './checklist-http.js';
import { Undoable } from '../undo/public.js';

/** Observed checks: appointing, lists, exports, reports and changes. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistSessionsController {
  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly reviewAccess: ChecklistReviewAccessService,
    private readonly workplaceSettings: ChecklistWorkplaceSettingsService,
    private readonly sessions: ChecklistSessionService,
  ) {}

  // ---- Sessions (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md, PR 289 lifecycle) ----
  @NeedsWorkplaceChecks() @Post('checklist-sessions')
  @Roles(...rolePolicies.checklistSessionsManage, ...rolePolicies.checklistSessionsCreateOwn)
  async createSession(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistSessionSchema.parse(body);
    const user = request.currentUser!;
    this.reviewAccess.assertSessionCreationObserver(user, input.observerId);
    const learnerScope = await this.reviewAccess.participantLearnerScope(user);
    return this.sessions.create(user.organizationId, input, user.id, learnerScope);
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/bulk')
  @Roles(...rolePolicies.checklistSessionsManage, ...rolePolicies.checklistSessionsCreateOwn)
  async bulkCreateSessions(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = bulkCreateChecklistSessionSchema.parse(body);
    const user = request.currentUser!;
    const learnerScope = await this.reviewAccess.participantLearnerScope(user);
    this.reviewAccess.assertSessionCreationObserver(user, input.observerId);
    const createOwn = !this.reviewAccess.canPickAnyObserver(user);
    return this.sessions.bulkCreate(user.organizationId, input, user.id, learnerScope, createOwn);
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/import/preview')
  @Roles(...rolePolicies.checklistSessionsImport)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_SESSION_IMPORT_BYTES, files: 1, fields: 0, parts: 1 } }))
  async previewSessionImport(@UploadedFile() file: SessionImportFile | undefined, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.sessions.previewImport(user.organizationId, file, await this.reviewAccess.participantLearnerScope(user));
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/import')
  @Roles(...rolePolicies.checklistSessionsImport)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_SESSION_IMPORT_BYTES, fieldSize: 2048, files: 1, fields: 1, parts: 2 } }))
  async importSessions(@UploadedFile() file: SessionImportFile | undefined, @Body() body: { settings?: string }, @Req() request: AuthenticatedRequest) {
    let settings: unknown;
    try { settings = JSON.parse(body.settings ?? ''); } catch { throw new BadRequestException('session_import.settings'); }
    const input = importChecklistSessionsSchema.parse(settings);
    const user = request.currentUser!;
    this.reviewAccess.assertSessionCreationObserver(user, input.observerId);
    return this.sessions.importSessions(user.organizationId, file, input, user.id, await this.reviewAccess.participantLearnerScope(user));
  }

  @Get('checklist-sessions')
  @Roles(...rolePolicies.checklistSessionsRead)
  async listSessions(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistSessionQuerySchema.parse(rawQuery);
    const [scope, viewer] = await Promise.all([this.reviewAccess.sessionScope(user), this.sessionViewerContext(user)]);
    return this.sessions.list(user.organizationId, query, scope, viewer);
  }

  @Get('checklist-sessions/to-conduct')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async listOwnSessions(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.sessions.list(user.organizationId, checklistSessionQuerySchema.parse(rawQuery),
      this.reviewAccess.observerActionScope(user), { isLearnerOnly: false, feedbackVisibility: 'live' });
  }

  // PR 336: registered before ':id' so 'export' is never swallowed as a session id.
  @RequiresConfirmation() @Get('checklist-sessions/export')
  @Roles(...rolePolicies.checklistSessionsManage)
  async exportSessions(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistSessionQuerySchema.parse(rawQuery);
    const scope = await this.reviewAccess.sessionManagementScope(user);
    return this.sessions.exportCsv(user.organizationId, query, scope, { id: user.id, locale: user.locale });
  }

  @RequiresConfirmation() @Get('checklist-sessions/export/summary')
  @Roles(...rolePolicies.checklistSessionsRead)
  async exportSessionSummary(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const query = checklistSessionSummaryQuerySchema.parse(rawQuery);
    const user = request.currentUser!;
    const [scope, viewer] = await Promise.all([this.reviewAccess.sessionScope(user), this.sessionViewerContext(user)]);
    return this.sessions.exportSummary(user.organizationId, query, scope, viewer,
      { id: user.id, locale: user.locale, isAdmin: user.roles.includes('admin') });
  }

  // Admin "new session" wizard lookups (PR 292) -- registered before ':id' so 'participants'
  // is never swallowed as a session id.
  @Get('checklist-sessions/participants')
  @Roles(...rolePolicies.checklistSessionsManage, ...rolePolicies.checklistSessionsCreateOwn)
  async listSessionParticipants(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const query = checklistSessionParticipantsQuerySchema.parse(rawQuery);
    const user = request.currentUser!;
    const learnerScope = await this.reviewAccess.participantLearnerScope(user);
    const createOwn = !this.reviewAccess.canPickAnyObserver(user);
    return this.sessions.listParticipants(user.organizationId, query, learnerScope, createOwn ? user.id : undefined);
  }

  @Get('checklist-sessions/:id')
  @Roles(...rolePolicies.checklistSessionsRead)
  async getSession(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const [scope, viewer] = await Promise.all([this.reviewAccess.sessionScope(user), this.sessionViewerContext(user)]);
    return this.sessions.get(sessionId, user.organizationId, scope, viewer);
  }

  // PR 370: one server-built object for the detailed report, PDF and XLSX.
  @Get('checklist-sessions/:id/report')
  @Roles(...rolePolicies.checklistSessionsRead)
  async getSessionReport(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const [scope, viewer] = await Promise.all([this.reviewAccess.sessionScope(user), this.sessionViewerContext(user)]);
    return presentLearnerReport(await this.sessions.getReport(sessionId, user.organizationId, scope, viewer, { id: user.id, isAdmin: user.roles.includes('admin') }));
  }

  // PR 372: PDF of the same report; the file language is the downloader's interface language.
  @Get('checklist-sessions/:id/report.pdf')
  @Roles(...rolePolicies.checklistSessionsRead)
  async downloadSessionReportPdf(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest, @Res() response: PdfDownloadResponse) {
    const user = request.currentUser!;
    const [scope, viewer] = await Promise.all([this.reviewAccess.sessionScope(user), this.sessionViewerContext(user)]);
    const { filename, pdf } = await this.sessions.getReportPdf(sessionId, user.organizationId, scope, viewer, { id: user.id, isAdmin: user.roles.includes('admin'), locale: user.locale });
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(pdf.length),
      'Cache-Control': 'private, no-store',
    });
    response.send(pdf);
  }

  @Get('checklist-sessions/:id/conduct')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async getConductSession(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const session = await this.sessions.get(sessionId, user.organizationId, this.reviewAccess.observerActionScope(user), {
      isLearnerOnly: false, feedbackVisibility: 'live',
    });
    return session;
  }

  @Get('checklist-sessions/:id/events')
  @Roles(...rolePolicies.checklistSessionsRead)
  async listSessionEvents(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionScope(user);
    return this.presentLearnerHistory(await this.sessions.listEvents(sessionId, user.organizationId, scope), sessionId, user, scope);
  }

  @NeedsWorkplaceChecks() @Patch('checklist-sessions/:id')
  @Roles(...rolePolicies.checklistSessionsManage)
  async updateSession(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistSessionSchema.parse(body);
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionManagementScope(user);
    return this.sessions.update(sessionId, user.organizationId, input, user.id, scope);
  }

  @Undoable('checklistSession') @Delete('checklist-sessions/:id')
  @Roles(...rolePolicies.checklistSessionsManage)
  async deleteSession(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionManagementScope(user);
    await this.sessions.deleteSession(sessionId, user.organizationId, user.id, scope);
    return { deleted: true as const };
  }

  @Post('checklist-sessions/:id/message')
  @Roles(...rolePolicies.checklistSessionsManage)
  async messageSessionParticipant(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = sendChecklistSessionMessageSchema.parse(body);
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionManagementScope(user);
    return this.sessions.sendMessageToParticipant(sessionId, user.organizationId, input.message, user.id, scope);
  }

  @NeedsWorkplaceChecks() @Post('checklist-sessions/:id/repeat')
  @Roles(...rolePolicies.checklistSessionsManage)
  async repeatSession(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionManagementScope(user);
    return this.sessions.repeatSession(sessionId, user.organizationId, user.id, scope);
  }

  @Get('checklist-sessions/:id/score-revisions')
  @Roles(...rolePolicies.checklistSessionsRead)
  async listScoreRevisions(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionScope(user);
    return this.presentLearnerHistory(await this.sessions.listScoreRevisions(sessionId, user.organizationId, scope), sessionId, user, scope);
  }

  private async presentLearnerHistory<T>(value: T, sessionId: string, user: NonNullable<AuthenticatedRequest['currentUser']>, scope: object): Promise<T> {
    if (!isLearnerOnly(user.roles)) return value;
    const session = await this.sessions.get(sessionId, user.organizationId, scope, await this.sessionViewerContext(user));
    if (session.observerId === user.id) return value;
    return session.result.visible && session.checklist.showPointsToLearner ? value : withoutLearnerPoints(value, !session.result.visible);
  }

  private async sessionViewerContext(user: AuthenticatedRequest['currentUser']): Promise<ChecklistSessionViewerContext> {
    const settings = await this.workplaceSettings.getSettings(user!.organizationId);
    return {
      isLearnerOnly: isLearnerOnly(user!.roles),
      feedbackVisibility: settings.feedbackVisibility,
      feedbackVisibilityBySheet: await this.checklistsService.feedbackVisibilityOverrides(user!.organizationId),
      observerId: user!.id,
    };
  }
}
