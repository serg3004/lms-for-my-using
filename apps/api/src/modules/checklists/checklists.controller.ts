import { presentLearnerInstance, presentLearnerReport, withoutLearnerPoints } from './checklist-learner-result.js';
import { MAX_SESSION_IMPORT_BYTES, type SessionImportFile } from './checklist-session-import.js';
import { BadRequestException, Body, Controller, Logger, ForbiddenException, NotFoundException, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Put, Delete, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, OrganizationScope, OrganizationScopeGuard, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { validateVoiceNoteFile, MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService, validateUploadFile } from '../upload/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { ChecklistScaleService } from './checklist-scale.service.js';
import { ChecklistSessionService } from './checklist-session.service.js';
import type { ChecklistSessionAction, ChecklistSessionViewerContext } from './checklist-session.service.js';
import { ChecklistWorkplaceSettingsService } from './checklist-workplace-settings.service.js';
import { listTemplates } from './checklist-templates.js';
import { startChecklistSchema } from './checklist-start.schemas.js';
import { voiceNoteFieldsSchema, type VoiceKind } from './checklist-voice-notes.js';
import { reorderSheetPhotosSchema, sheetPhotoCaptionSchema, updateSheetPhotoSchema } from './checklist-sheet-photos.js';
import { ChecklistsService } from './checklists.service.js';
import { ObjectAccessGuard, ObjectAccessList, ObjectAccessListInterceptor, ObjectAccessScope } from '../object-access/public.js';
import {
  assignChecklistSchema,
  assignChecklistReviewerSchema,
  transferChecklistInstanceSchema,
  bulkAssignChecklistSchema,
  bulkCreateChecklistSessionSchema,
  importChecklistSessionsSchema,
  bulkChecklistActionSchema,
  checklistListQuerySchema,
  checklistTemplatesQuerySchema,
  createChecklistFromTemplateSchema,
  createChecklistFromOrgTemplateSchema,
  createChecklistOrgTemplateSchema,
  deleteChecklistResultSchema,
  updateChecklistOrgTemplateSchema,
  updateChecklistPublicAccessSchema,
  checklistLocationCapturePointSchema,
  checklistSessionParticipantsQuerySchema,
  createChecklistItemGroupSchema,
  createChecklistItemSchema,
  copyChecklistAnswerSetSchema,
  copyChecklistScaleSchema,
  createChecklistAnswerSetSchema,
  updateChecklistAnswerSetSchema,
  createChecklistScaleSchema,
  createChecklistSchema,
  createChecklistSessionSchema,
  checklistSessionQuerySchema,
  checklistSessionSummaryQuerySchema,
  sendChecklistSessionMessageSchema,
  checklistSessionTransitionSchema,
  reviewChecklistItemResultSchema,
  skipChecklistItemSchema,
  signChecklistInstanceSchema,
  submitChecklistItemResultSchema,
  submitChecklistLocationCaptureSchema,
  submitChecklistSessionFeedbackSchema,
  submitChecklistSessionContextSchema,
  updateChecklistItemGroupSchema,
  updateChecklistLayoutSchema,
  deleteChecklistItemGroupQuerySchema,
  updateChecklistItemSchema,
  updateChecklistScaleSchema,
  updateChecklistSchema,
  updateChecklistSessionSchema,
  updateChecklistWorkplaceSettingsSchema,
  checklistAnalyticsQuerySchema,
  checklistManagerAnalyticsExportQuerySchema,
  checklistManagerAnalyticsQuerySchema,
  checklistSheetAnalyticsQuerySchema,
  checklistAnalyticsFilterSetSchema,
  checklistAnalyticsDashboardLayoutSchema,
  checklistAnalyticsSliceQuerySchema,
  checklistAnalyticsEmployeesQuerySchema,
  checklistItemAnalyticsQuerySchema,
  checklistAnalyticsExportQuerySchema,
  checklistQueueQuerySchema,
  recalculateChecklistScoreSchema,
  markChecklistSessionObserverUnavailableSchema,
} from './checklists.schemas.js';
import { Undoable } from '../undo/public.js';
const ALLOWED_ITEM_PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

type FileDownloadResponse = {
  set(headers: Record<string, string>): FileDownloadResponse;
  status(code: number): FileDownloadResponse;
  send(body?: Buffer): FileDownloadResponse;
};
/** PR 400: image bytes for `<img>` (PR 509: also a voice recording for `<audio>`); private cache, revalidated by ETag so an unchanged picture is a 304. */
function sendPrivateImage(ifNoneMatch: string | undefined, response: FileDownloadResponse, file: { bytes: Buffer; mimeType: string; version: string | number }) {
  const etag = `"${file.version}"`;
  const headers = { 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
  if (ifNoneMatch === etag) {
    response.set(headers).status(304).send();
    return;
  }
  response.set({ ...headers, 'Content-Length': String(file.bytes.length) }).send(file.bytes);
}

type PdfDownloadResponse = {
  set(headers: Record<string, string>): PdfDownloadResponse;
  send(body: Buffer): PdfDownloadResponse;
};
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertUuid(id: string) {
  if (!UUID_PATTERN.test(id)) throw new BadRequestException('Invalid checklist id');
}

@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistsController {
  private readonly logger = new Logger(ChecklistsController.name);

  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly uploadService: UploadService,
    private readonly reviewAccess: ChecklistReviewAccessService,
    private readonly workplaceSettings: ChecklistWorkplaceSettingsService,
    private readonly sessions: ChecklistSessionService,
    private readonly scales: ChecklistScaleService,
    private readonly answerSets: ChecklistAnswerSetService,
  ) {}

  // ---- Workplace-training settings (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md) ----
  @Get('checklists/workplace-settings')
  @Roles(...rolePolicies.checklistWorkplaceSettingsRead)
  getWorkplaceSettings(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    // PR 365: roster names belong to the access settings, so only their editors get them (the admin).
    return this.workplaceSettings.getSettings(user.organizationId, rolePolicies.checklistAccessSettingsWrite.some((role) => user.roles.includes(role)));
  }
  @Patch('checklists/workplace-settings')
  @Roles(...rolePolicies.checklistWorkplaceSettingsWrite)
  async updateWorkplaceSettings(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistWorkplaceSettingsSchema.parse(body);
    const user = request.currentUser!;
    // PR 365: the other three roles change every other setting but not who may be an observer.
    if (!rolePolicies.checklistAccessSettingsWrite.some((role) => user.roles.includes(role)) && await this.workplaceSettings.changesAccessSettings(user.organizationId, input)) {
      throw new ForbiddenException('Only an administrator can change who may be an observer');
    }
    return this.workplaceSettings.updateSettings(user.organizationId, input, user.id);
  }

  // ---- Templates ----
  @Get('checklists')
  @Roles(...rolePolicies.checklistsRead)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('checklist')
  listChecklists(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const { status, search } = checklistListQuerySchema.parse(rawQuery);
    return this.checklistsService.listChecklists(request.currentUser!.organizationId, status, request.currentUser!, search);
  }

  /** PR 511: what the organization allows, for the builder: a checklist cannot switch on what is off here. */
  @Get('checklists/input-policy')
  @Roles(...rolePolicies.checklistsRead)
  getInputPolicy(@Req() request: AuthenticatedRequest) {
    return this.checklistsService.getInputPolicy(request.currentUser!.organizationId);
  }

  @Get('checklists/analytics')
  @Roles(...rolePolicies.checklistReviewWrite)
  async getAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.reviewQueueScope(user);
    return this.checklistsService.getAnalytics(user.organizationId, checklistAnalyticsQuerySchema.parse(rawQuery), scope);
  }

  /** PR 459: the sheets the viewer may pick in the Analytics tab. */
  @Get('checklists/analytics/sheets')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsSheets(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistSheetAnalyticsQuerySchema.pick({ from: true, to: true }).parse(rawQuery);
    return this.checklistsService.listAnalyticsSheets(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), query);
  }

  /** PR 459: metrics over several sheets (completion, scale levels, answered/left, plan/fact, queue). */
  @Get('checklists/analytics/overview')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getSheetAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getSheetAnalytics(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistSheetAnalyticsQuerySchema.parse(rawQuery));
  }

  /** PR 518: the filters of the Analytics tab (the viewer's own set and the organization default). */
  @Get('checklists/analytics/filter-set')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getAnalyticsFilterSet(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsFilterSet(user.organizationId, user.id);
  }

  @Put('checklists/analytics/filter-set')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async saveAnalyticsFilterSet(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.saveAnalyticsFilterSet(user.organizationId, user, checklistAnalyticsFilterSetSchema.parse(body));
  }

  /** PR 520: the finished results behind a pie sector or a heat map cell. */
  @Get('checklists/analytics/sessions')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsSlice(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsSlice(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistAnalyticsSliceQuerySchema.parse(rawQuery));
  }

  /** PR 521: the finished checks that have a place (the map card). */
  @Get('checklists/analytics/places')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsPlaces(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsPlaces(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistSheetAnalyticsQuerySchema.parse(rawQuery));
  }

  /** PR 520: the dashboard widgets (the viewer's own layout and the organization default). */
  @Get('checklists/analytics/dashboard-layout')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getAnalyticsDashboardLayout(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getAnalyticsDashboardLayout(user.organizationId, user.id);
  }

  @Put('checklists/analytics/dashboard-layout')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async saveAnalyticsDashboardLayout(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.saveAnalyticsDashboardLayout(user.organizationId, user, checklistAnalyticsDashboardLayoutSchema.parse(body));
  }

  /** PR 518: employees of the viewer's scope for the employee filter. */
  @Get('checklists/analytics/employees')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async listAnalyticsEmployees(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistAnalyticsEmployeesQuerySchema.parse(rawQuery);
    return this.checklistsService.listAnalyticsEmployees(user.organizationId, await this.reviewAccess.participantLearnerScope(user), query.search);
  }

  /** PR 463: the current view of the Analytics tab as CSV/XLSX (declared before `checklists/:id/...` so `analytics` is never read as an id). */
  @Get('checklists/analytics/export')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async exportAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.exportAnalytics(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), checklistAnalyticsExportQuerySchema.parse(rawQuery));
  }

  /** PR 464: public (link/QR) entry settings of a free sheet. Read: every sheet role (the token only for an administrator). */
  @Get('checklists/:id/public-access')
  @Roles(...rolePolicies.checklistsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getPublicAccess(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    assertUuid(id);
    const user = request.currentUser!;
    return this.checklistsService.getPublicAccess(user.organizationId, id, user);
  }

  @Patch('checklists/:id/public-access')
  @Roles(...rolePolicies.checklistAccessSettingsWrite)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async updatePublicAccess(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    assertUuid(id);
    const user = request.currentUser!;
    return this.checklistsService.updatePublicAccess(user.organizationId, id, user, updateChecklistPublicAccessSchema.parse(body));
  }

  /** PR 464: a new token; the old link stops working at once. */
  @Post('checklists/:id/public-access/reissue')
  @Roles(...rolePolicies.checklistAccessSettingsWrite)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async reissuePublicAccess(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    assertUuid(id);
    const user = request.currentUser!;
    return this.checklistsService.reissuePublicAccess(user.organizationId, id, user);
  }

  /** PR 460: one sheet by criteria, groups, feedback fields or notes. */
  @Get('checklists/:id/analytics/items')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getItemAnalytics(@Param('id') id: string, @Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new BadRequestException('Invalid checklist id');
    const user = request.currentUser!;
    return this.checklistsService.getItemAnalytics(user.organizationId, user, await this.reviewAccess.participantLearnerScope(user), id, checklistItemAnalyticsQuerySchema.parse(rawQuery));
  }

  @Get('checklists/manager-analytics')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async getManagerAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const [scope, settings] = await Promise.all([
      this.reviewAccess.participantLearnerScope(user),
      this.workplaceSettings.getSettings(user.organizationId),
    ]);
    return this.checklistsService.getManagerAnalytics(
      user.organizationId,
      checklistManagerAnalyticsQuerySchema.parse(rawQuery),
      scope,
      { high: settings.highPerformanceThreshold, low: settings.lowThreshold },
      user.roles,
    );
  }

  @Get('checklists/manager-analytics/export')
  @Roles(...rolePolicies.checklistManagerAnalyticsRead)
  async exportManagerAnalytics(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const [scope, settings] = await Promise.all([
      this.reviewAccess.participantLearnerScope(user),
      this.workplaceSettings.getSettings(user.organizationId),
    ]);
    return this.checklistsService.exportManagerAnalytics(
      user.organizationId,
      checklistManagerAnalyticsExportQuerySchema.parse(rawQuery),
      scope,
      { high: settings.highPerformanceThreshold, low: settings.lowThreshold },
      { id: user.id, locale: user.locale },
      user.roles,
    );
  }

  @Get('checklist-templates')
  @Roles(...rolePolicies.checklistsCreate)
  listChecklistTemplates(@Query() rawQuery: unknown) {
    return { items: listTemplates(checklistTemplatesQuerySchema.parse(rawQuery).locale) };
  }

  @Post('checklists/from-template')
  @Roles(...rolePolicies.checklistsCreate)
  createChecklistFromTemplate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistFromTemplateSchema.parse(body);
    return this.checklistsService.createFromTemplate(input.templateKey, input.locale, request.currentUser!.organizationId, request.currentUser!.id, input.folderId);
  }

  // PR 367: organization templates. Everyone who builds sheets reads and starts from them; only an administrator changes them.
  @Get('checklist-org-templates')
  @Roles(...rolePolicies.checklistsCreate)
  listOrgTemplates(@Req() request: AuthenticatedRequest) {
    return this.checklistsService.listOrgTemplates(request.currentUser!.organizationId).then((items) => ({ items }));
  }
  @Post('checklist-org-templates')
  @Roles(...rolePolicies.checklistTemplatesManage)
  async createOrgTemplate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.createOrgTemplate(user.organizationId, createChecklistOrgTemplateSchema.parse(body), user.id);
  }
  @Patch('checklist-org-templates/:id')
  @Roles(...rolePolicies.checklistTemplatesManage)
  async updateOrgTemplate(@Param('id') templateId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.updateOrgTemplate(templateId, user.organizationId, updateChecklistOrgTemplateSchema.parse(body), user.id);
  }
  @Undoable('checklistTemplate') @Delete('checklist-org-templates/:id')
  @Roles(...rolePolicies.checklistTemplatesManage)
  async deleteOrgTemplate(@Param('id') templateId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.deleteOrgTemplate(templateId, user.organizationId, user.id);
    return { id: templateId };
  }
  @Post('checklists/from-org-template')
  @Roles(...rolePolicies.checklistsCreate)
  async createChecklistFromOrgTemplate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const input = createChecklistFromOrgTemplateSchema.parse(body);
    return this.checklistsService.createFromOrgTemplate(input.templateId, user.organizationId, user.id, input.folderId);
  }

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

  // PR 353: catalog and self-start of free-access checklists. Declared before `checklists/:id` so
  // `free` is not parsed as a checklist id. The subject of a start is always the caller.
  @Get('checklists/free')
  @Roles(...rolePolicies.checklistsStartFree)
  listFreeChecklists(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.listFreeChecklists(user.organizationId, user.id);
  }
  @Post('checklists/:id/start')
  @Roles(...rolePolicies.checklistsStartFree)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async startFreeChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest, @Body() body?: unknown) {
    const user = request.currentUser!;
    return presentLearnerInstance(await this.checklistsService.startFreeChecklist(checklistId, user.organizationId, user.id, startChecklistSchema.parse(body ?? {}).workplaceToken), !isLearnerOnly(user.roles));
  }

  @Get('checklists/:id')
  @Roles(...rolePolicies.checklistsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  getChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.getChecklist(checklistId, request.currentUser!.organizationId);
  }
  @Post('checklists')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.checklistsCreate)
  @OrganizationScope('body', 'organizationId')
  async createChecklist(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistSchema.parse(body);
    this.assertMayUseFreeAccess(input.accessMode, request.currentUser!);
    return this.checklistsService.createChecklist(input, request.currentUser!.id);
  }
  @Patch('checklists/:id')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async updateChecklist(@Param('id') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistSchema.parse(body);
    if (input.accessMode !== undefined) await this.assertMayChangeAccessMode(checklistId, input.accessMode, request.currentUser!);
    if (input.folderId !== undefined) await this.checklistsService.assertCanPlaceInFolder(input.folderId, request.currentUser!.organizationId, request.currentUser!);
    if (input.moduleSettings?.observers !== undefined
      && !rolePolicies.checklistAccessSettingsWrite.some((role) => request.currentUser!.roles.includes(role))
      && await this.checklistsService.changesSheetObservers(checklistId, request.currentUser!.organizationId, input.moduleSettings.observers)) {
      throw new ForbiddenException('Only an administrator can change who may observe a checklist');
    }
    if (input.allowEditByAll !== undefined) await this.checklistsService.assertCanChangeEditAccess(checklistId, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.updateChecklist(checklistId, request.currentUser!.organizationId, input, request.currentUser!.id);
  }
  // PR 394: declared before any `checklists/:id` route that could swallow "bulk" as an id.
  @Post('checklists/bulk')
  @Roles(...rolePolicies.checklistsCreate)
  async bulkChecklistAction(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = bulkChecklistActionSchema.parse(body);
    if (input.action === 'move') await this.checklistsService.assertCanPlaceInFolder(input.folderId ?? null, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.bulkAction(input.action, input.ids, request.currentUser!.organizationId, request.currentUser!, input.folderId ?? null);
  }
  @Post('checklists/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  copyChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.copyChecklist(checklistId, request.currentUser!.organizationId, request.currentUser!.id, this.mayUseFreeAccess(request.currentUser!));
  }
  // PR 355: cover image. The cover is private storage; GET returns a short-lived signed URL.
  @Post('checklists/:id/cover')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadCover(
    @Param('id') checklistId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_ITEM_PHOTO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be used as a cover');
    }
    validateUploadFile(file);
    const user = request.currentUser!;
    const uploaded = await this.uploadService.uploadChecklistCover(file, user.organizationId, checklistId);
    try {
      return await this.checklistsService.replaceCover(checklistId, user.organizationId, user.id, uploaded);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }
  @Get('checklists/:id/cover')
  @Roles(...rolePolicies.checklistInstancesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  getCover(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getCoverDownload(checklistId, user.organizationId, user.id, !isLearnerOnly(user.roles));
  }
  // PR 400: the picture itself, served by the API (the browser cannot reach the storage).
  @Get('checklists/:id/cover/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getCoverFile(@Param('id') checklistId: string, @Headers('if-none-match') ifNoneMatch: string | undefined, @Req() request: AuthenticatedRequest, @Res() response: FileDownloadResponse) {
    const user = request.currentUser!;
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getCoverFile(checklistId, user.organizationId, user.id, !isLearnerOnly(user.roles)));
  }
  @Delete('checklists/:id/cover')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async removeCover(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.removeCover(checklistId, request.currentUser!.organizationId, request.currentUser!.id);
  }
  // PR 421: extra pictures of a sheet (up to 6), shown to the employee during the pass.
  @Post('checklists/:id/photos')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadSheetPhoto(
    @Param('id') checklistId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_ITEM_PHOTO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be used as a picture');
    }
    validateUploadFile(file);
    const { caption } = sheetPhotoCaptionSchema.parse(body ?? {});
    // PR 432: step timings, so a slow or stuck upload shows where the time goes.
    const startedAt = Date.now();
    this.logger.log(`Sheet photo ${checklistId}: received ${file.size} bytes`);
    await this.checklistsService.assertSheetPhotoRoom(checklistId, user.organizationId);
    const uploaded = await this.uploadService.uploadChecklistSheetPhoto(file, user.organizationId, checklistId);
    this.logger.log(`Sheet photo ${checklistId}: stored after ${Date.now() - startedAt} ms`);
    try {
      const created = await this.checklistsService.addSheetPhoto(checklistId, user.organizationId, user.id, uploaded, caption);
      this.logger.log(`Sheet photo ${checklistId}: saved after ${Date.now() - startedAt} ms`);
      return created;
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }
  @Put('checklists/:id/photos/order')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async reorderSheetPhotos(@Param('id') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    return this.checklistsService.reorderSheetPhotos(checklistId, user.organizationId, reorderSheetPhotosSchema.parse(body).ids);
  }
  @Patch('checklists/:id/photos/:photoId')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async updateSheetPhoto(@Param('id') checklistId: string, @Param('photoId') photoId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    return this.checklistsService.updateSheetPhoto(checklistId, photoId, user.organizationId, updateSheetPhotoSchema.parse(body).caption);
  }
  @Delete('checklists/:id/photos/:photoId')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async removeSheetPhoto(@Param('id') checklistId: string, @Param('photoId') photoId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    await this.checklistsService.removeSheetPhoto(checklistId, photoId, user.organizationId, user.id);
  }
  @Get('checklists/:id/photos/:photoId/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getSheetPhotoFile(@Param('id') checklistId: string, @Param('photoId') photoId: string, @Headers('if-none-match') ifNoneMatch: string | undefined, @Req() request: AuthenticatedRequest, @Res() response: FileDownloadResponse) {
    const user = request.currentUser!;
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getSheetPhotoFile(checklistId, photoId, user.organizationId, user.id, !isLearnerOnly(user.roles)));
  }
  @Undoable('checklist') @Delete('checklists/:id')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async deleteChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.deleteChecklist(checklistId, request.currentUser!.organizationId, request.currentUser!.id);
  }

  // ---- Items ----
  @Get('checklists/:checklistId/items')
  @Roles(...rolePolicies.checklistsRead)
  listItems(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.listItems(checklistId, request.currentUser!.organizationId);
  }
  @Post('checklists/:checklistId/items')
  @Roles(...rolePolicies.checklistsCreate)
  async createItem(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = createChecklistItemSchema.parse(body);
    return this.checklistsService.createItem(checklistId, request.currentUser!.organizationId, input, request.currentUser!.locale);
  }
  @Patch('checklist-items/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async updateItem(@Param('id') itemId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ itemId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistItemSchema.parse(body);
    return this.checklistsService.updateItem(itemId, request.currentUser!.organizationId, input);
  }
  // PR 457: copy this criterion's explanation rule to the other criteria of the sheet with the same scale.
  @Post('checklist-items/:id/apply-note-rule')
  @Roles(...rolePolicies.checklistsCreate)
  async applyNoteRule(@Param('id') itemId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ itemId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.applyNoteRuleToScale(itemId, request.currentUser!.organizationId);
  }
  @Undoable('checklistItem') @Delete('checklist-items/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteItem(@Param('id') itemId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ itemId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.deleteItem(itemId, request.currentUser!.organizationId);
  }

  // ---- Item groups (PR 296 observation-sheet builder) ----
  @Get('checklists/:checklistId/groups')
  @Roles(...rolePolicies.checklistsRead)
  listItemGroups(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.listItemGroups(checklistId, request.currentUser!.organizationId);
  }
  @Post('checklists/:checklistId/groups')
  @Roles(...rolePolicies.checklistsCreate)
  async createItemGroup(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = createChecklistItemGroupSchema.parse(body);
    return this.checklistsService.createItemGroup(checklistId, request.currentUser!.organizationId, input);
  }
  @Patch('checklist-item-groups/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async updateItemGroup(@Param('id') groupId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ groupId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistItemGroupSchema.parse(body);
    return this.checklistsService.updateItemGroup(groupId, request.currentUser!.organizationId, input);
  }
  @Undoable('checklistItemGroup') @Delete('checklist-item-groups/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteItemGroup(@Param('id') groupId: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ groupId }, user.organizationId, user);
    const { items } = deleteChecklistItemGroupQuerySchema.parse(query);
    return this.checklistsService.deleteItemGroup(groupId, user.organizationId, user.id, items);
  }
  @Put('checklists/:checklistId/layout')
  @Roles(...rolePolicies.checklistsCreate)
  async updateLayout(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistLayoutSchema.parse(body);
    return this.checklistsService.updateLayout(checklistId, request.currentUser!.organizationId, input);
  }
  @Post('checklist-item-groups/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  async copyItemGroup(@Param('id') groupId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ groupId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.copyItemGroup(groupId, request.currentUser!.organizationId);
  }

  // ---- Evaluation scales (PR 293) ----
  @Get('checklist-scales')
  @Roles(...rolePolicies.checklistsRead)
  listScales(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.scales.list(user.organizationId, user.locale, user);
  }
  @Get('checklist-scales/:id')
  @Roles(...rolePolicies.checklistsRead)
  getScale(@Param('id') scaleId: string, @Req() request: AuthenticatedRequest) {
    return this.scales.get(scaleId, request.currentUser!.organizationId, request.currentUser!);
  }
  @Post('checklist-scales')
  @Roles(...rolePolicies.checklistsCreate)
  createScale(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistScaleSchema.parse(body);
    const user = request.currentUser!;
    return this.scales.create(user.organizationId, input, user.id);
  }
  @Patch('checklist-scales/:id')
  @Roles(...rolePolicies.checklistsCreate)
  updateScale(@Param('id') scaleId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistScaleSchema.parse(body);
    const user = request.currentUser!;
    return this.scales.update(scaleId, user.organizationId, input, user.id);
  }
  @Post('checklist-scales/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  copyScale(@Param('id') scaleId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = copyChecklistScaleSchema.parse(body ?? {});
    const user = request.currentUser!;
    return this.scales.copy(scaleId, user.organizationId, input.name, user.id);
  }
  @Undoable('checklistScaleArchive') @Post('checklist-scales/:id/archive')
  @Roles(...rolePolicies.checklistsCreate)
  archiveScale(@Param('id') scaleId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.scales.archive(scaleId, user.organizationId, user.id);
  }
  @Undoable('checklistScale') @Delete('checklist-scales/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteScale(@Param('id') scaleId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.scales.remove(scaleId, user.organizationId, user.id);
  }

  // ---- Answer sets for the feedback section (PR 405) ----
  @Get('checklist-answer-sets')
  @Roles(...rolePolicies.checklistsRead)
  listAnswerSets(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.answerSets.list(user.organizationId, user.roles.includes('admin'));
  }
  @Get('checklist-answer-sets/:id')
  @Roles(...rolePolicies.checklistsRead)
  getAnswerSet(@Param('id') answerSetId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.answerSets.get(answerSetId, user.organizationId, user.roles.includes('admin'));
  }
  @Post('checklist-answer-sets')
  @Roles(...rolePolicies.checklistsCreate)
  createAnswerSet(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistAnswerSetSchema.parse(body);
    const user = request.currentUser!;
    return this.answerSets.create(user.organizationId, input, user.id);
  }
  @Patch('checklist-answer-sets/:id')
  @Roles(...rolePolicies.checklistsCreate)
  updateAnswerSet(@Param('id') answerSetId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistAnswerSetSchema.parse(body);
    const user = request.currentUser!;
    return this.answerSets.update(answerSetId, user.organizationId, input, user.id);
  }
  @Post('checklist-answer-sets/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  copyAnswerSet(@Param('id') answerSetId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = copyChecklistAnswerSetSchema.parse(body ?? {});
    const user = request.currentUser!;
    return this.answerSets.copy(answerSetId, user.organizationId, input.name, user.id);
  }
  @Undoable('checklistAnswerSetArchive') @Post('checklist-answer-sets/:id/archive')
  @Roles(...rolePolicies.checklistsCreate)
  archiveAnswerSet(@Param('id') answerSetId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.answerSets.archive(answerSetId, user.organizationId, user.id);
  }
  @Undoable('checklistAnswerSet') @Delete('checklist-answer-sets/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteAnswerSet(@Param('id') answerSetId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.answerSets.remove(answerSetId, user.organizationId, user.id);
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
  @Patch('checklist-instances/:instanceId/items/:itemId')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async submitItemResult(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = submitChecklistItemResultSchema.parse(body);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.submitItemResult(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
      input,
    ), isObserver || !isLearnerOnly(user.roles));
  }
  @Delete('checklist-instances/:instanceId/items/:itemId/answer')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async clearItemAnswer(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.clearItemAnswer(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
    ), isObserver || !isLearnerOnly(user.roles));
  }
  @Post('checklist-instances/:instanceId/items/:itemId/skip')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async skipItem(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = skipChecklistItemSchema.parse(body);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.skipItem(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
      input,
    ), isObserver || !isLearnerOnly(user.roles));
  }
  @Post('checklist-instances/:instanceId/items/:itemId/photo')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadItemPhoto(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_ITEM_PHOTO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be attached');
    }
    validateUploadFile(file);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    const isPrivileged = isObserver || !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    await this.checklistsService.assertInstanceWritable(
      instanceId,
      user.organizationId,
      user.id,
      isPrivileged,
    );
    const uploaded = await this.uploadService.uploadChecklistItemPhoto(file, user.organizationId, instanceId, itemId);
    try {
      return presentLearnerInstance(await this.checklistsService.attachItemPhoto(
        instanceId,
        itemId,
        user.organizationId,
        user.id,
        isPrivileged,
        uploaded,
      ), isPrivileged);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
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
  // Plan 28.11 (9): the checked person signs on the screen; the same people who may fill the sheet may hand it over to sign.
  @Post('checklist-instances/:instanceId/signature')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async signInstance(@Param('instanceId') instanceId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = signChecklistInstanceSchema.parse(body);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) throw new NotFoundException('Checklist assignment not found');
    const isPrivileged = !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return presentLearnerInstance(await this.checklistsService.signInstance(instanceId, user.organizationId, user.id, isPrivileged, input), isPrivileged);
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
  // PR 406а: same access rules as the upload above; only while the sheet is still writable.
  @Delete('checklist-instances/:instanceId/items/:itemId/photo')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async removeItemPhoto(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    const isPrivileged = isObserver || !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.removeItemPhoto(instanceId, itemId, user.organizationId, user.id, isPrivileged), isPrivileged);
  }
  @Get('checklist-instances/:instanceId/items/:itemId/photo')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getItemPhoto(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return this.checklistsService.getItemPhotoDownload(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
    );
  }
  // PR 400: the photo itself, same access rules as the signed-URL route above.
  @Get('checklist-instances/:instanceId/items/:itemId/photo/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getItemPhotoFile(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: FileDownloadResponse,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getItemPhotoFile(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
    ));
  }
  // PR 509: voice recordings of the comment of an answer. Write access is the answer photo's; the file is served only through the API.
  private async voiceActor(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string, write: boolean) {
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (write && !isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    const isPrivileged = isObserver || !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return isPrivileged;
  }

  /** PR 511: dictation and voice as this check should offer them (organization policy combined with the checklist's mode). */
  @Get('checklist-instances/:instanceId/voice-settings')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getVoiceSettings(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getVoiceSettings(instanceId, user.organizationId, user.id, await this.voiceActor(user, instanceId, false));
  }

  /** PR 512: a reviewer's voice comment follows the review: the reviewer roles, access to this check, and the check waits for review. */
  private async reviewerVoiceActor(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string) {
    if (!rolePolicies.checklistReviewWrite.some((role) => user.roles.includes(role))) throw new NotFoundException('Checklist assignment not found');
    await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return true;
  }
  private voiceWriteActor(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string, place: VoiceKind['place']) {
    return place === 'reviewer_comment' ? this.reviewerVoiceActor(user, instanceId) : this.voiceActor(user, instanceId, true);
  }

  @Get('checklist-instances/:instanceId/voice-notes')
  @Roles(...rolePolicies.checklistInstancesRead)
  async listVoiceNotes(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.listVoiceNotes(instanceId, user.organizationId, user.id, await this.voiceActor(user, instanceId, false));
  }
  @Post('checklist-instances/:instanceId/items/:itemId/voice-notes')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn, ...rolePolicies.checklistReviewWrite)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadVoiceNote(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const fields = voiceNoteFieldsSchema.parse(body ?? {});
    if (fields.place === 'summary') throw new BadRequestException('A summary recording has no criterion');
    return this.storeVoiceNote(instanceId, itemId, file, fields, request);
  }

  /** PR 512: the session's closing texts (strengths, development areas, next steps) have no criterion. */
  @Post('checklist-instances/:instanceId/voice-notes')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadSummaryVoiceNote(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const fields = voiceNoteFieldsSchema.parse(body ?? {});
    if (fields.place !== 'summary') throw new BadRequestException('Use the criterion route for this recording');
    return this.storeVoiceNote(instanceId, null, file, fields, request);
  }

  private async storeVoiceNote(
    instanceId: string,
    itemId: string | null,
    file: Express.Multer.File | undefined,
    fields: ReturnType<typeof voiceNoteFieldsSchema.parse>,
    request: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    const mimeType = validateVoiceNoteFile(file);
    const user = request.currentUser!;
    const kind: VoiceKind = { place: fields.place, field: fields.field ?? null };
    const isPrivileged = await this.voiceWriteActor(user, instanceId, fields.place);
    await this.checklistsService.assertVoiceNoteRoom(instanceId, itemId, user.organizationId, user.id, isPrivileged, fields.replaceId, fields.durationMs, kind);
    const uploaded = await this.uploadService.uploadChecklistVoiceNote(file, mimeType, user.organizationId, instanceId);
    try {
      return await this.checklistsService.addVoiceNote(instanceId, itemId, user.organizationId, user.id, isPrivileged, uploaded, fields.durationMs, fields.replaceId, kind);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }
  @Get('checklist-instances/:instanceId/voice-notes/:noteId/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getVoiceNoteFile(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: FileDownloadResponse,
  ) {
    const user = request.currentUser!;
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getVoiceNoteFile(instanceId, noteId, user.organizationId, user.id, await this.voiceActor(user, instanceId, false)));
  }
  @Delete('checklist-instances/:instanceId/voice-notes/:noteId')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn, ...rolePolicies.checklistReviewWrite)
  async removeVoiceNote(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Param('noteId', ParseUUIDPipe) noteId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const place = await this.checklistsService.getVoiceNotePlace(instanceId, noteId, user.organizationId);
    await this.checklistsService.removeVoiceNote(instanceId, noteId, user.organizationId, user.id, await this.voiceWriteActor(user, instanceId, place));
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

  // ---- Sessions (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md, PR 289 lifecycle) ----
  @Post('checklist-sessions')
  @Roles(...rolePolicies.checklistSessionsManage, ...rolePolicies.checklistSessionsCreateOwn)
  async createSession(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistSessionSchema.parse(body);
    const user = request.currentUser!;
    this.reviewAccess.assertSessionCreationObserver(user, input.observerId);
    const learnerScope = await this.reviewAccess.participantLearnerScope(user);
    return this.sessions.create(user.organizationId, input, user.id, learnerScope);
  }
  @Post('checklist-sessions/bulk')
  @Roles(...rolePolicies.checklistSessionsManage, ...rolePolicies.checklistSessionsCreateOwn)
  async bulkCreateSessions(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = bulkCreateChecklistSessionSchema.parse(body);
    const user = request.currentUser!;
    const learnerScope = await this.reviewAccess.participantLearnerScope(user);
    this.reviewAccess.assertSessionCreationObserver(user, input.observerId);
    const createOwn = !this.reviewAccess.canPickAnyObserver(user);
    return this.sessions.bulkCreate(user.organizationId, input, user.id, learnerScope, createOwn);
  }
  @Post('checklist-sessions/import/preview')
  @Roles(...rolePolicies.checklistSessionsImport)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_SESSION_IMPORT_BYTES, files: 1, fields: 0, parts: 1 } }))
  async previewSessionImport(@UploadedFile() file: SessionImportFile | undefined, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.sessions.previewImport(user.organizationId, file, await this.reviewAccess.participantLearnerScope(user));
  }

  @Post('checklist-sessions/import')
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
  @Get('checklist-sessions/export')
  @Roles(...rolePolicies.checklistSessionsManage)
  async exportSessions(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const query = checklistSessionQuerySchema.parse(rawQuery);
    const scope = await this.reviewAccess.sessionManagementScope(user);
    return this.sessions.exportCsv(user.organizationId, query, scope, { id: user.id, locale: user.locale });
  }
  @Get('checklist-sessions/export/summary')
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
  @Patch('checklist-sessions/:id')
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
  @Post('checklist-sessions/:id/start')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionStart(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('start', sessionId, body, request);
  }
  @Post('checklist-sessions/:id/pause')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionPause(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('pause', sessionId, body, request);
  }
  @Post('checklist-sessions/:id/resume')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionResume(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('resume', sessionId, body, request);
  }
  @Post('checklist-sessions/:id/complete')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  transitionComplete(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('complete', sessionId, body, request);
  }
  @Post('checklist-sessions/:id/cancel')
  @Roles(...rolePolicies.checklistSessionsManage)
  transitionCancel(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.transitionSession('cancel', sessionId, body, request);
  }
  @Post('checklist-sessions/:id/repeat')
  @Roles(...rolePolicies.checklistSessionsManage)
  async repeatSession(@Param('id') sessionId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const scope = await this.reviewAccess.sessionManagementScope(user);
    return this.sessions.repeatSession(sessionId, user.organizationId, user.id, scope);
  }

  // Observer unavailable is own-only for every role; reassignment keeps checklistSessionsManage.
  @Post('checklist-sessions/:id/observer-unavailable')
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
  @Patch('checklist-sessions/:id/feedback')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async submitFeedback(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = submitChecklistSessionFeedbackSchema.parse(body);
    const user = request.currentUser!;
    const scope = this.reviewAccess.observerActionScope(user);
    return this.sessions.submitFeedback(sessionId, user.organizationId, input, user.id, scope);
  }

  @Patch('checklist-sessions/:id/context')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async submitContext(@Param('id') sessionId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = submitChecklistSessionContextSchema.parse(body);
    const user = request.currentUser!;
    const scope = this.reviewAccess.observerActionScope(user);
    return this.sessions.submitContext(sessionId, user.organizationId, input, scope, user.id);
  }

  // ---- Geolocation capture (PR 290) ----
  @Post('checklist-sessions/:id/location/:point')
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

  /**
   * PR 298: closes PR 286's unfinished "server-side enforcement" of `feedbackVisibility` for the
   * one read path that actually needs it -- the employee's own session list/detail. Only the
   * caller's own learner-ness and the tenant's policy matter here, never a per-session override.
   */
  private mayUseFreeAccess(user: NonNullable<AuthenticatedRequest['currentUser']>) {
    return rolePolicies.checklistFreeAccessCreate.some((role) => user.roles.includes(role));
  }

  /** PR 366: other roles with `checklistsCreate` only create "assigned" checklists. */
  private assertMayUseFreeAccess(accessMode: 'assigned' | 'free', user: NonNullable<AuthenticatedRequest['currentUser']>) {
    if (accessMode === 'free' && !this.mayUseFreeAccess(user)) {
      throw new ForbiddenException('Only an administrator can create a free-access checklist');
    }
  }

  /** Switching the mode in either direction is administrator-only; resending the stored value is not a change. */
  private async assertMayChangeAccessMode(checklistId: string, accessMode: 'assigned' | 'free', user: NonNullable<AuthenticatedRequest['currentUser']>) {
    if (this.mayUseFreeAccess(user)) return;
    const current = await this.checklistsService.getChecklist(checklistId, user.organizationId);
    if (current.accessMode !== accessMode) throw new ForbiddenException('Only an administrator can change the free-access mode of a checklist');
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
