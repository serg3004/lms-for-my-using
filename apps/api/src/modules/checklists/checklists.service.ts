import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, MAX_VOICE_NOTE_BYTES, UploadService } from '../upload/public.js';
import { ChecklistScaleService } from './checklist-scale.service.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { ChecklistOrgTemplates } from './checklist-org-templates.js';
import { ChecklistAnalyticsFilters } from './checklist-analytics-filter-set.js';
import { ChecklistAnalyticsDashboardLayouts } from './checklist-analytics-dashboard-layout.js';
import { ChecklistSheetAnalytics } from './checklist-sheet-analytics.js';
import { ChecklistAnalyticsExport } from './checklist-analytics-export.js';
import { ChecklistItemAnalytics } from './checklist-item-analytics.js';
import { ChecklistSheetPhotos } from './checklist-sheet-photos.js';
import { ChecklistVoiceNotes, type VoiceKind } from './checklist-voice-notes.js';
import { ChecklistBulkActions, type ChecklistBulkAction } from './checklist-bulk-actions.js';
import { ChecklistPublicAccess } from './checklist-public-access.js';
import { ChecklistResultDeletion } from './checklist-result-deletion.js';
import { ChecklistInstanceReport, type InstanceReportViewer } from './checklist-instance-report.js';
import { ChecklistInstanceTransfer, type TransferActor, type TransferInput } from './checklist-instance-transfer.js';
import { ChecklistSheetAnalyticsQuery, ChecklistAnalyticsFilterSetInput, ChecklistAnalyticsDashboardLayoutInput, ChecklistAnalyticsSliceQuery, ChecklistItemAnalyticsQuery, ChecklistAnalyticsExportQuery, type UpdateChecklistPublicAccessInput } from './checklists.schemas.js';
import { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import { ChecklistScoring } from './checklist-scoring.js';
import { ChecklistSheetAccess } from './checklist-sheet-access.js';
import { ChecklistCover } from './checklist-cover.js';
import { ChecklistLibrary } from './checklist-library.js';
import { ChecklistSettingsUpdate } from './checklist-settings-update.js';
import { ChecklistCopy } from './checklist-copy.js';
import { ChecklistEditor } from './checklist-editor.js';
import { ChecklistGroupEditor } from './checklist-group-editor.js';
import { ChecklistInstanceReader } from './checklist-instance-reader.js';
import { ChecklistCompletion } from './checklist-completion.js';
import { ChecklistRecompute } from './checklist-recompute.js';
import { ChecklistWriteGuard } from './checklist-write-guard.js';
import { ChecklistAnswers } from './checklist-answers.js';
import { ChecklistItemPhotos } from './checklist-item-photos.js';
import { ChecklistAssignment } from './checklist-assignment.js';
import { ChecklistFree } from './checklist-free.js';
import { ChecklistManagerAnalytics } from './checklist-manager-analytics.js';

export { MAX_PINNED_CHECKLISTS, PINNED_LIMIT_MESSAGE, ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE, assertFeedbackSettingsConsistent, type ManagerAnalyticsEmployeeRow, type ManagerAnalyticsManagerRow, type ManagerAnalyticsDepartmentRow } from './checklist-selects.js';

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly scaleService: ChecklistScaleService = new ChecklistScaleService(prisma, auditLog),
    private readonly answerSetService: ChecklistAnswerSetService = new ChecklistAnswerSetService(prisma, auditLog),
  ) {
    // Plain helpers, not providers: built here so Nest does not try to inject them.
    this.resultDeletion = new ChecklistResultDeletion(prisma, auditLog);
    this.orgTemplates = new ChecklistOrgTemplates(prisma, auditLog);
    this.runtime = new ChecklistRuntimeReader(answerSetService, prisma);
    this.scoring = new ChecklistScoring(prisma, this.runtime);
    this.access = new ChecklistSheetAccess(prisma);
    this.cover = new ChecklistCover(prisma, uploadService, auditLog, this.access);
    this.sheetPhotos = new ChecklistSheetPhotos(
      prisma,
      uploadService,
      auditLog,
      (checklistId, organizationId, userId, isPrivileged) => this.access.assertSheetMediaVisible(checklistId, organizationId, userId, isPrivileged),
      MAX_BUFFERED_UPLOAD_SIZE_BYTES,
    );
    this.library = new ChecklistLibrary(this.access, prisma, answerSetService, auditLog);
    this.settings = new ChecklistSettingsUpdate(prisma, answerSetService, auditLog);
    this.copies = new ChecklistCopy(prisma, this.access, this.orgTemplates, { uploadService, sheetPhotos: this.sheetPhotos, auditLog });
    this.editor = new ChecklistEditor(prisma, this.library, scaleService);
    this.groups = new ChecklistGroupEditor(prisma, this.library, auditLog);
    this.instances = new ChecklistInstanceReader(prisma, this.runtime);
    this.guard = new ChecklistWriteGuard(prisma);
    this.recompute = new ChecklistRecompute(prisma, this.runtime, this.scoring, this.instances);
    this.completion = new ChecklistCompletion(prisma, this.runtime, this.scoring, this.recompute, { auditLog, answerSetService });
    this.answers = new ChecklistAnswers(prisma, this.runtime, this.recompute, this.guard, { scoring: this.scoring, uploadService, instances: this.instances });
    this.itemPhotos = new ChecklistItemPhotos(prisma, this.guard, uploadService, this.recompute, auditLog);
    this.assignment = new ChecklistAssignment(prisma, this.runtime, this.scoring, auditLog);
    this.free = new ChecklistFree(prisma, this.assignment, auditLog);
    this.voiceNotes = new ChecklistVoiceNotes(
      prisma,
      uploadService,
      auditLog,
      (instanceId, organizationId, requesterId, isPrivileged) => this.guard.assertInstanceWritable(instanceId, organizationId, requesterId, isPrivileged),
      MAX_VOICE_NOTE_BYTES,
      (instanceId, organizationId) => this.instances.assertAwaitingReview(instanceId, organizationId),
    );
    this.instanceTransfer = new ChecklistInstanceTransfer(prisma, auditLog);
    this.instanceReport = new ChecklistInstanceReport({
      prisma, auditLog,
      breakdown: (instanceId, organizationId, formula) => this.scoring.getScoreBreakdown(instanceId, organizationId, formula),
      history: (instanceId, organizationId) => this.instanceTransfer.history(instanceId, organizationId),
      readPhotoBytes: (key, max) => this.readPhotoBytes(key, max),
    });
    this.analyticsFilters = new ChecklistAnalyticsFilters(prisma);
    this.analyticsDashboardLayouts = new ChecklistAnalyticsDashboardLayouts(prisma);
    this.sheetAnalytics = new ChecklistSheetAnalytics(prisma);
    this.itemAnalytics = new ChecklistItemAnalytics(prisma, this.sheetAnalytics);
    this.analyticsExport = new ChecklistAnalyticsExport(this.sheetAnalytics, this.itemAnalytics, auditLog);
    this.publicAccess = new ChecklistPublicAccess(prisma, auditLog);
    this.bulkActions = new ChecklistBulkActions(prisma, auditLog, {
      setStatus: (id, organizationId, status, actorId) => this.settings.updateChecklist(id, organizationId, { status }, actorId),
      remove: (id, organizationId, actorId) => this.library.deleteChecklist(id, organizationId, actorId),
      setFolder: (id, organizationId, folderId, actorId) => this.settings.updateChecklist(id, organizationId, { folderId }, actorId),
    });
    this.analytics = new ChecklistManagerAnalytics(prisma, auditLog);
  }

  private readonly resultDeletion: ChecklistResultDeletion;
  private readonly instanceTransfer: ChecklistInstanceTransfer;
  private readonly instanceReport: ChecklistInstanceReport;
  private readonly orgTemplates: ChecklistOrgTemplates;
  private readonly sheetPhotos: ChecklistSheetPhotos;
  private readonly voiceNotes: ChecklistVoiceNotes;
  private readonly analyticsFilters: ChecklistAnalyticsFilters;
  private readonly analyticsDashboardLayouts: ChecklistAnalyticsDashboardLayouts;
  private readonly sheetAnalytics: ChecklistSheetAnalytics;
  private readonly itemAnalytics: ChecklistItemAnalytics;
  private readonly analyticsExport: ChecklistAnalyticsExport;
  private readonly bulkActions: ChecklistBulkActions;
  private readonly publicAccess: ChecklistPublicAccess;
  /** PR 464: public (link/QR) entry settings; only an administrator changes them. */
  getPublicAccess(organizationId: string, id: string, actor: { id: string; roles: readonly string[] }) {
    return this.publicAccess.get(organizationId, id, actor);
  }
  updatePublicAccess(organizationId: string, id: string, actor: { id: string; roles: readonly string[] }, input: UpdateChecklistPublicAccessInput) {
    return this.publicAccess.update(organizationId, id, actor, input);
  }
  reissuePublicAccess(organizationId: string, id: string, actor: { id: string; roles: readonly string[] }) {
    return this.publicAccess.reissue(organizationId, id, actor);
  }
  /** PR 394: bulk archive / draft / publish / delete with per-sheet outcomes. */
  bulkAction(action: ChecklistBulkAction, ids: readonly string[], organizationId: string, actor: { id: string; roles: readonly string[] }, folderId: string | null = null) {
    return this.bulkActions.run(action, ids, organizationId, actor, folderId);
  }
  /** PR 372: photo bytes for the report PDF; null when the object is missing or over the limit. */
  readPhotoBytes(objectKey: string, maxBytes: number) { return this.uploadService.getObjectBytes(objectKey, maxBytes); }
  // ---- PR 367: administrator-only deletion of results and organization templates ----
  deleteResult(instanceId: string, organizationId: string, reason: string, actorId: string) { return this.resultDeletion.delete(instanceId, organizationId, reason, actorId); }
  restoreResult(instanceId: string, organizationId: string, actorId: string) { return this.resultDeletion.restore(instanceId, organizationId, actorId); }
  listDeletedResults(organizationId: string) { return this.resultDeletion.listDeleted(organizationId); }
  listOrgTemplates(organizationId: string) { return this.orgTemplates.list(organizationId); }
  createOrgTemplate(organizationId: string, input: Parameters<ChecklistOrgTemplates['create']>[1], actorId: string) { return this.orgTemplates.create(organizationId, input, actorId); }
  updateOrgTemplate(templateId: string, organizationId: string, input: Parameters<ChecklistOrgTemplates['update']>[2], actorId: string) { return this.orgTemplates.update(templateId, organizationId, input, actorId); }
  deleteOrgTemplate(templateId: string, organizationId: string, actorId: string) { return this.orgTemplates.remove(templateId, organizationId, actorId); }
  /** PR 421: extra pictures of a sheet. */
  // PR 509: voice recordings of the comment of an answer.
  listVoiceNotes(instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean) { return this.voiceNotes.list(instanceId, organizationId, requesterId, isPrivileged); }
  assertVoiceNoteRoom(instanceId: string, itemId: string | null, organizationId: string, requesterId: string, isPrivileged: boolean, replaceId?: string, durationMs?: number, kind?: VoiceKind) { return this.voiceNotes.assertHasRoom(instanceId, itemId, organizationId, requesterId, isPrivileged, replaceId, durationMs, kind); }
  getVoiceNotePlace(instanceId: string, noteId: string, organizationId: string) { return this.voiceNotes.placeOf(instanceId, noteId, organizationId); }
  addVoiceNote(instanceId: string, itemId: string | null, organizationId: string, requesterId: string, isPrivileged: boolean, uploaded: { objectKey: string; mimeType: string; sizeBytes: number }, durationMs: number, replaceId?: string, kind?: VoiceKind) { return this.voiceNotes.add(instanceId, itemId, organizationId, requesterId, isPrivileged, uploaded, durationMs, replaceId, kind); }
  removeVoiceNote(instanceId: string, noteId: string, organizationId: string, requesterId: string, isPrivileged: boolean) { return this.voiceNotes.remove(instanceId, noteId, organizationId, requesterId, isPrivileged); }
  getVoiceNoteFile(instanceId: string, noteId: string, organizationId: string, requesterId: string, isPrivileged: boolean) { return this.voiceNotes.getFile(instanceId, noteId, organizationId, requesterId, isPrivileged); }
  assertSheetPhotoRoom(checklistId: string, organizationId: string) { return this.sheetPhotos.assertHasRoom(checklistId, organizationId); }
  addSheetPhoto(checklistId: string, organizationId: string, actorId: string, uploaded: { objectKey: string; mimeType: string }, caption: string) { return this.sheetPhotos.add(checklistId, organizationId, actorId, uploaded, caption); }
  updateSheetPhoto(checklistId: string, photoId: string, organizationId: string, caption: string) { return this.sheetPhotos.setCaption(checklistId, photoId, organizationId, caption); }
  reorderSheetPhotos(checklistId: string, organizationId: string, ids: readonly string[]) { return this.sheetPhotos.reorder(checklistId, organizationId, ids); }
  removeSheetPhoto(checklistId: string, photoId: string, organizationId: string, actorId: string) { return this.sheetPhotos.remove(checklistId, photoId, organizationId, actorId); }
  getSheetPhotoFile(checklistId: string, photoId: string, organizationId: string, userId: string, isPrivileged: boolean) { return this.sheetPhotos.getFile(checklistId, photoId, organizationId, userId, isPrivileged); }
  /** PR 477: hand an unfinished self-filled check over to a colleague (rules in checklist-instance-transfer.ts). */
  transferInstanceCandidates(instanceId: string, actor: TransferActor) { return this.instanceTransfer.candidates(instanceId, actor); }
  transferInstance(instanceId: string, actor: TransferActor, input: TransferInput) { return this.instanceTransfer.transfer(instanceId, actor, input); }
  listTransferredAway(userId: string, organizationId: string) { return this.instanceTransfer.transferredAway(userId, organizationId); }
  listTransferHistory(instanceId: string, organizationId: string) { return this.instanceTransfer.history(instanceId, organizationId); }
  getInstanceReport(instanceId: string, viewer: InstanceReportViewer) { return this.instanceReport.get(instanceId, viewer); }
  getInstanceReportPdf(instanceId: string, viewer: InstanceReportViewer) { return this.instanceReport.pdf(instanceId, viewer); }
  /**
   * PR 299 — manager checklist analytics: employee-first aggregation over `ChecklistSession`
   * (the workplace-training overlay, not every async `ChecklistInstance`) for the `/manager/checklists`
   * dashboard. `userScope` comes from `ChecklistReviewAccessService.participantLearnerScope()` --
   * `{}` for admin, the unified `OrganizationAccessScopeService.user()` filter for a manager.
   *
   * `lowThreshold` is deliberately nullable (DEC-CHKS-001, docs/status/OPEN_DECISIONS.md defers a
   * concrete value) -- when unset we bucket by the instance's own `passed` flag instead of
   * inventing a percentage cutoff no one configured.
   */
  /** PR 459: sheets the viewer may pick in the Analytics tab (administrator all, others their own and accessible ones). */
  listAnalyticsSheets(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: Pick<ChecklistSheetAnalyticsQuery, 'from' | 'to'>) {
    return this.sheetAnalytics.listSheets(organizationId, actor, userScope, query);
  }
  /** PR 459: metrics over the chosen sheets (all accessible ones when none is chosen). */
  getSheetAnalytics(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery) {
    return this.sheetAnalytics.overview(organizationId, actor, userScope, query);
  }
  /** PR 518: the analytics filter set of the viewer and of the organization. */
  getAnalyticsFilterSet(organizationId: string, userId: string) {
    return this.analyticsFilters.getSet(organizationId, userId);
  }
  saveAnalyticsFilterSet(organizationId: string, actor: { id: string; roles: readonly string[] }, input: ChecklistAnalyticsFilterSetInput) {
    return this.analyticsFilters.saveSet(organizationId, actor, input, () => { throw new ForbiddenException('Only an administrator can set the organization default'); });
  }
  /** PR 520: the finished results behind one slice of the dashboard. */
  getAnalyticsSlice(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: ChecklistAnalyticsSliceQuery) {
    return this.sheetAnalytics.slice(organizationId, actor, userScope, query);
  }
  /** PR 521: the finished checks that have a place, for the map card. */
  getAnalyticsPlaces(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery) {
    return this.sheetAnalytics.places(organizationId, actor, userScope, query);
  }
  /** PR 520: the dashboard layout of the viewer and of the organization. */
  getAnalyticsDashboardLayout(organizationId: string, userId: string) {
    return this.analyticsDashboardLayouts.get(organizationId, userId);
  }
  saveAnalyticsDashboardLayout(organizationId: string, actor: { id: string; roles: readonly string[] }, input: ChecklistAnalyticsDashboardLayoutInput) {
    return this.analyticsDashboardLayouts.save(organizationId, actor, input, () => { throw new ForbiddenException('Only an administrator can set the organization default'); });
  }
  listAnalyticsEmployees(organizationId: string, userScope: Prisma.UserWhereInput, search: string | undefined) {
    return this.analyticsFilters.employees(organizationId, userScope, search);
  }
  /** PR 460: one sheet by criteria, groups, feedback fields or notes (404 for a sheet the viewer may not open). */
  getItemAnalytics(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, checklistId: string, query: ChecklistItemAnalyticsQuery) {
    return this.itemAnalytics.items(organizationId, actor, userScope, checklistId, query);
  }
  /** PR 463: the current view of the Analytics tab as CSV/XLSX rows. */
  exportAnalytics(organizationId: string, actor: { id: string; roles: readonly string[]; locale?: string | null }, userScope: Prisma.UserWhereInput, query: ChecklistAnalyticsExportQuery) {
    return this.analyticsExport.export(organizationId, actor, userScope, query);
  }
  private readonly runtime: ChecklistRuntimeReader;
  private readonly scoring: ChecklistScoring;
  private readonly access: ChecklistSheetAccess;
  private readonly cover: ChecklistCover;
  private readonly library: ChecklistLibrary;
  private readonly settings: ChecklistSettingsUpdate;
  private readonly copies: ChecklistCopy;
  private readonly editor: ChecklistEditor;
  private readonly groups: ChecklistGroupEditor;
  private readonly instances: ChecklistInstanceReader;
  private readonly guard: ChecklistWriteGuard;
  private readonly recompute: ChecklistRecompute;
  private readonly completion: ChecklistCompletion;
  private readonly answers: ChecklistAnswers;
  private readonly itemPhotos: ChecklistItemPhotos;
  private readonly assignment: ChecklistAssignment;
  private readonly free: ChecklistFree;
  private readonly analytics: ChecklistManagerAnalytics;

  // ---- What an assigned check looks like: the sheet frozen when it was given out, or the live one for old rows. ----

  // ---- Points, percentage and whether every criterion is answered. ----
  computeInstanceScore(...args: Parameters<ChecklistScoring['computeInstanceScore']>) { return this.scoring.computeInstanceScore(...args); }
  getScoreBreakdown(...args: Parameters<ChecklistScoring['getScoreBreakdown']>) { return this.scoring.getScoreBreakdown(...args); }

  // ---- Who sees a sheet's media and who may edit the sheet. ----
  assertCanPlaceInFolder(...args: Parameters<ChecklistSheetAccess['assertCanPlaceInFolder']>) { return this.access.assertCanPlaceInFolder(...args); }
  assertCanEdit(...args: Parameters<ChecklistSheetAccess['assertCanEdit']>) { return this.access.assertCanEdit(...args); }
  assertCanChangeEditAccess(...args: Parameters<ChecklistSheetAccess['assertCanChangeEditAccess']>) { return this.access.assertCanChangeEditAccess(...args); }

  // ---- The cover picture of a sheet. ----
  replaceCover(...args: Parameters<ChecklistCover['replaceCover']>) { return this.cover.replaceCover(...args); }
  removeCover(...args: Parameters<ChecklistCover['removeCover']>) { return this.cover.removeCover(...args); }
  getCoverDownload(...args: Parameters<ChecklistCover['getCoverDownload']>) { return this.cover.getCoverDownload(...args); }
  getCoverFile(...args: Parameters<ChecklistCover['getCoverFile']>) { return this.cover.getCoverFile(...args); }

  // ---- Sheets: listing, creating, settings, copies, templates and removal. ----
  createFromOrgTemplate(...args: Parameters<ChecklistCopy['createFromOrgTemplate']>) { return this.copies.createFromOrgTemplate(...args); }
  listChecklists(...args: Parameters<ChecklistLibrary['listChecklists']>) { return this.library.listChecklists(...args); }
  changesSheetObservers(...args: Parameters<ChecklistLibrary['changesSheetObservers']>) { return this.library.changesSheetObservers(...args); }
  feedbackVisibilityOverrides(...args: Parameters<ChecklistLibrary['feedbackVisibilityOverrides']>) { return this.library.feedbackVisibilityOverrides(...args); }
  getChecklist(...args: Parameters<ChecklistLibrary['getChecklist']>) { return this.library.getChecklist(...args); }
  createChecklist(...args: Parameters<ChecklistLibrary['createChecklist']>) { return this.library.createChecklist(...args); }
  getInputPolicy(...args: Parameters<ChecklistLibrary['getInputPolicy']>) { return this.library.getInputPolicy(...args); }
  getVoiceSettings(...args: Parameters<ChecklistLibrary['getVoiceSettings']>) { return this.library.getVoiceSettings(...args); }
  updateChecklist(...args: Parameters<ChecklistSettingsUpdate['updateChecklist']>) { return this.settings.updateChecklist(...args); }
  copyChecklist(...args: Parameters<ChecklistCopy['copyChecklist']>) { return this.copies.copyChecklist(...args); }
  createFromTemplate(...args: Parameters<ChecklistCopy['createFromTemplate']>) { return this.copies.createFromTemplate(...args); }
  deleteChecklist(...args: Parameters<ChecklistLibrary['deleteChecklist']>) { return this.library.deleteChecklist(...args); }

  // ---- Groups and criteria of a sheet. ----
  listItemGroups(...args: Parameters<ChecklistGroupEditor['listItemGroups']>) { return this.groups.listItemGroups(...args); }
  createItemGroup(...args: Parameters<ChecklistGroupEditor['createItemGroup']>) { return this.groups.createItemGroup(...args); }
  updateItemGroup(...args: Parameters<ChecklistGroupEditor['updateItemGroup']>) { return this.groups.updateItemGroup(...args); }
  deleteItemGroup(...args: Parameters<ChecklistGroupEditor['deleteItemGroup']>) { return this.groups.deleteItemGroup(...args); }
  updateLayout(...args: Parameters<ChecklistGroupEditor['updateLayout']>) { return this.groups.updateLayout(...args); }
  copyItemGroup(...args: Parameters<ChecklistGroupEditor['copyItemGroup']>) { return this.groups.copyItemGroup(...args); }
  listItems(...args: Parameters<ChecklistEditor['listItems']>) { return this.editor.listItems(...args); }
  createItem(...args: Parameters<ChecklistEditor['createItem']>) { return this.editor.createItem(...args); }
  updateItem(...args: Parameters<ChecklistEditor['updateItem']>) { return this.editor.updateItem(...args); }
  applyNoteRuleToScale(...args: Parameters<ChecklistEditor['applyNoteRuleToScale']>) { return this.editor.applyNoteRuleToScale(...args); }
  deleteItem(...args: Parameters<ChecklistEditor['deleteItem']>) { return this.editor.deleteItem(...args); }

  // ---- Reading assigned checks: one, lists, the review queue and their events. ----
  getInstance(...args: Parameters<ChecklistInstanceReader['getInstance']>) { return this.instances.getInstance(...args); }
  listMyInstances(...args: Parameters<ChecklistInstanceReader['listMyInstances']>) { return this.instances.listMyInstances(...args); }
  listInstancesForChecklist(...args: Parameters<ChecklistInstanceReader['listInstancesForChecklist']>) { return this.instances.listInstancesForChecklist(...args); }
  listPendingReview(...args: Parameters<ChecklistInstanceReader['listPendingReview']>) { return this.instances.listPendingReview(...args); }
  searchReviewQueue(...args: Parameters<ChecklistInstanceReader['searchReviewQueue']>) { return this.instances.searchReviewQueue(...args); }
  listEvents(...args: Parameters<ChecklistInstanceReader['listEvents']>) { return this.instances.listEvents(...args); }

  // ---- Recounting a check, signing and finishing it. ----
  finishInstance(...args: Parameters<ChecklistCompletion['finishInstance']>) { return this.completion.finishInstance(...args); }
  finishIncompleteInstance(...args: Parameters<ChecklistCompletion['finishIncompleteInstance']>) { return this.completion.finishIncompleteInstance(...args); }
  refreshScaleSnapshot(...args: Parameters<ChecklistCompletion['refreshScaleSnapshot']>) { return this.completion.refreshScaleSnapshot(...args); }

  // ---- Answering criteria and reviewing the answers. ----
  assertInstanceWritable(...args: Parameters<ChecklistWriteGuard['assertInstanceWritable']>) { return this.guard.assertInstanceWritable(...args); }
  submitItemResult(...args: Parameters<ChecklistAnswers['submitItemResult']>) { return this.answers.submitItemResult(...args); }
  clearItemAnswer(...args: Parameters<ChecklistAnswers['clearItemAnswer']>) { return this.answers.clearItemAnswer(...args); }
  skipItem(...args: Parameters<ChecklistAnswers['skipItem']>) { return this.answers.skipItem(...args); }
  reviewItemResult(...args: Parameters<ChecklistAnswers['reviewItemResult']>) { return this.answers.reviewItemResult(...args); }
  signInstance(...args: Parameters<ChecklistAnswers['signInstance']>) { return this.answers.signInstance(...args); }

  // ---- Photos given as evidence for a criterion. ----
  attachItemPhoto(...args: Parameters<ChecklistItemPhotos['attachItemPhoto']>) { return this.itemPhotos.attachItemPhoto(...args); }
  removeItemPhoto(...args: Parameters<ChecklistItemPhotos['removeItemPhoto']>) { return this.itemPhotos.removeItemPhoto(...args); }
  getItemPhotoDownload(...args: Parameters<ChecklistItemPhotos['getItemPhotoDownload']>) { return this.itemPhotos.getItemPhotoDownload(...args); }
  getItemPhotoFile(...args: Parameters<ChecklistItemPhotos['getItemPhotoFile']>) { return this.itemPhotos.getItemPhotoFile(...args); }

  // ---- Giving a check to a person, free self-checks and naming the reviewer. ----
  assignChecklist(...args: Parameters<ChecklistAssignment['assignChecklist']>) { return this.assignment.assignChecklist(...args); }
  bulkAssignChecklist(...args: Parameters<ChecklistAssignment['bulkAssignChecklist']>) { return this.assignment.bulkAssignChecklist(...args); }
  listFreeChecklists(...args: Parameters<ChecklistFree['listFreeChecklists']>) { return this.free.listFreeChecklists(...args); }
  startFreeChecklist(...args: Parameters<ChecklistFree['startFreeChecklist']>) { return this.free.startFreeChecklist(...args); }
  assignReviewer(...args: Parameters<ChecklistAssignment['assignReviewer']>) { return this.assignment.assignReviewer(...args); }

  // ---- Figures for a manager and their export. ----
  getAnalytics(...args: Parameters<ChecklistManagerAnalytics['getAnalytics']>) { return this.analytics.getAnalytics(...args); }
  getManagerAnalytics(...args: Parameters<ChecklistManagerAnalytics['getManagerAnalytics']>) { return this.analytics.getManagerAnalytics(...args); }
  exportManagerAnalytics(...args: Parameters<ChecklistManagerAnalytics['exportManagerAnalytics']>) { return this.analytics.exportManagerAnalytics(...args); }
}
