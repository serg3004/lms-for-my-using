import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { UploadService } from '../upload/public.js';
import { ChecklistScaleService } from './checklist-scale.service.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { ChecklistOrgTemplates } from './checklist-org-templates.js';
import { ChecklistVoiceNotes, type VoiceActor, type VoiceSlot } from './checklist-voice-notes.js';
import { type ChecklistBulkAction } from './checklist-bulk-actions.js';
import { type InstanceReportViewer } from './checklist-instance-report.js';
import { type TransferActor, type TransferInput } from './checklist-instance-transfer.js';
import { ChecklistSheetAnalyticsQuery, ChecklistAnalyticsFilterSetInput, ChecklistAnalyticsDashboardLayoutInput, ChecklistAnalyticsSliceQuery, ChecklistItemAnalyticsQuery, ChecklistAnalyticsExportQuery, type UpdateChecklistPublicAccessInput } from './checklists.schemas.js';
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
import { ChecklistWriteGuard } from './checklist-write-guard.js';
import { ChecklistAnswers } from './checklist-answers.js';
import { ChecklistItemPhotos } from './checklist-item-photos.js';
import { ChecklistAssignment } from './checklist-assignment.js';
import { ChecklistFree } from './checklist-free.js';
import { ChecklistManagerAnalytics } from './checklist-manager-analytics.js';
import { buildChecklistParts, type ChecklistParts } from './checklist-service-parts.js';

export { MAX_PINNED_CHECKLISTS, PINNED_LIMIT_MESSAGE, ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE, assertFeedbackSettingsConsistent, type ManagerAnalyticsEmployeeRow } from './checklist-selects.js';

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly scaleService: ChecklistScaleService = new ChecklistScaleService(prisma, auditLog),
    private readonly answerSetService: ChecklistAnswerSetService = new ChecklistAnswerSetService(prisma, auditLog),
  ) {
    // Plain helpers, not providers: built by a function so Nest does not try to inject them.
    this.parts = buildChecklistParts({ prisma, uploadService, auditLog, scaleService, answerSetService });
  }

  private readonly parts: ChecklistParts;
  /** PR 464: public (link/QR) entry settings; only an administrator changes them. */
  getPublicAccess(organizationId: string, id: string, actor: { id: string; roles: readonly string[] }) {
    return this.parts.publicAccess.get(organizationId, id, actor);
  }
  updatePublicAccess(organizationId: string, id: string, actor: { id: string; roles: readonly string[] }, input: UpdateChecklistPublicAccessInput) {
    return this.parts.publicAccess.update(organizationId, id, actor, input);
  }
  reissuePublicAccess(organizationId: string, id: string, actor: { id: string; roles: readonly string[] }) {
    return this.parts.publicAccess.reissue(organizationId, id, actor);
  }
  /** PR 394: bulk archive / draft / publish / delete with per-sheet outcomes. */
  bulkAction(action: ChecklistBulkAction, ids: readonly string[], organizationId: string, actor: { id: string; roles: readonly string[] }, folderId: string | null = null) {
    return this.parts.bulkActions.run(action, ids, organizationId, actor, folderId);
  }
  /** PR 372: photo bytes for the report PDF; null when the object is missing or over the limit. */
  readPhotoBytes(objectKey: string, maxBytes: number) { return this.uploadService.getObjectBytes(objectKey, maxBytes); }
  // ---- PR 367: administrator-only deletion of results and organization templates ----
  deleteResult(instanceId: string, organizationId: string, reason: string, actorId: string) { return this.parts.resultDeletion.delete(instanceId, organizationId, reason, actorId); }
  restoreResult(instanceId: string, organizationId: string, actorId: string) { return this.parts.resultDeletion.restore(instanceId, organizationId, actorId); }
  listDeletedResults(organizationId: string) { return this.parts.resultDeletion.listDeleted(organizationId); }
  listOrgTemplates(organizationId: string) { return this.parts.orgTemplates.list(organizationId); }
  createOrgTemplate(organizationId: string, input: Parameters<ChecklistOrgTemplates['create']>[1], actorId: string) { return this.parts.orgTemplates.create(organizationId, input, actorId); }
  updateOrgTemplate(templateId: string, organizationId: string, input: Parameters<ChecklistOrgTemplates['update']>[2], actorId: string) { return this.parts.orgTemplates.update(templateId, organizationId, input, actorId); }
  deleteOrgTemplate(templateId: string, organizationId: string, actorId: string) { return this.parts.orgTemplates.remove(templateId, organizationId, actorId); }
  // PR 509: voice recordings of the comment of an answer.
  listVoiceNotes(instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean) { return this.parts.voiceNotes.list(instanceId, organizationId, requesterId, isPrivileged); }
  assertVoiceNoteRoom(slot: VoiceSlot, actor: VoiceActor) { return this.parts.voiceNotes.assertHasRoom(slot, actor); }
  getVoiceNotePlace(instanceId: string, noteId: string, organizationId: string) { return this.parts.voiceNotes.placeOf(instanceId, noteId, organizationId); }
  addVoiceNote(...args: Parameters<ChecklistVoiceNotes['add']>) { return this.parts.voiceNotes.add(...args); }
  removeVoiceNote(instanceId: string, noteId: string, organizationId: string, requesterId: string, isPrivileged: boolean) { return this.parts.voiceNotes.remove(instanceId, noteId, organizationId, requesterId, isPrivileged); }
  getVoiceNoteFile(instanceId: string, noteId: string, organizationId: string, requesterId: string, isPrivileged: boolean) { return this.parts.voiceNotes.getFile(instanceId, noteId, organizationId, requesterId, isPrivileged); }
  /** PR 421: extra pictures of a sheet. */
  assertSheetPhotoRoom(checklistId: string, organizationId: string) { return this.parts.sheetPhotos.assertHasRoom(checklistId, organizationId); }
  addSheetPhoto(checklistId: string, organizationId: string, actorId: string, uploaded: { objectKey: string; mimeType: string }, caption: string) { return this.parts.sheetPhotos.add(checklistId, organizationId, actorId, uploaded, caption); }
  updateSheetPhoto(checklistId: string, photoId: string, organizationId: string, caption: string) { return this.parts.sheetPhotos.setCaption(checklistId, photoId, organizationId, caption); }
  reorderSheetPhotos(checklistId: string, organizationId: string, ids: readonly string[]) { return this.parts.sheetPhotos.reorder(checklistId, organizationId, ids); }
  removeSheetPhoto(checklistId: string, photoId: string, organizationId: string, actorId: string) { return this.parts.sheetPhotos.remove(checklistId, photoId, organizationId, actorId); }
  getSheetPhotoFile(checklistId: string, photoId: string, organizationId: string, userId: string, isPrivileged: boolean) { return this.parts.sheetPhotos.getFile(checklistId, photoId, organizationId, userId, isPrivileged); }
  /** PR 477: hand an unfinished self-filled check over to a colleague (rules in checklist-instance-transfer.ts). */
  transferInstanceCandidates(instanceId: string, actor: TransferActor) { return this.parts.instanceTransfer.candidates(instanceId, actor); }
  transferInstance(instanceId: string, actor: TransferActor, input: TransferInput) { return this.parts.instanceTransfer.transfer(instanceId, actor, input); }
  listTransferredAway(userId: string, organizationId: string) { return this.parts.instanceTransfer.transferredAway(userId, organizationId); }
  listTransferHistory(instanceId: string, organizationId: string) { return this.parts.instanceTransfer.history(instanceId, organizationId); }
  getInstanceReport(instanceId: string, viewer: InstanceReportViewer) { return this.parts.instanceReport.get(instanceId, viewer); }
  getInstanceReportPdf(instanceId: string, viewer: InstanceReportViewer) { return this.parts.instanceReport.pdf(instanceId, viewer); }
  /** PR 459: sheets the viewer may pick in the Analytics tab (administrator all, others their own and accessible ones). */
  listAnalyticsSheets(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: Pick<ChecklistSheetAnalyticsQuery, 'from' | 'to'>) {
    return this.parts.sheetAnalytics.listSheets(organizationId, actor, userScope, query);
  }
  /** PR 459: metrics over the chosen sheets (all accessible ones when none is chosen). */
  getSheetAnalytics(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery) {
    return this.parts.sheetAnalytics.overview(organizationId, actor, userScope, query);
  }
  /** PR 518: the analytics filter set of the viewer and of the organization. */
  getAnalyticsFilterSet(organizationId: string, userId: string) {
    return this.parts.analyticsFilters.getSet(organizationId, userId);
  }
  saveAnalyticsFilterSet(organizationId: string, actor: { id: string; roles: readonly string[] }, input: ChecklistAnalyticsFilterSetInput) {
    return this.parts.analyticsFilters.saveSet(organizationId, actor, input, () => { throw new ForbiddenException('Only an administrator can set the organization default'); });
  }
  /** PR 520: the finished results behind one slice of the dashboard. */
  getAnalyticsSlice(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: ChecklistAnalyticsSliceQuery) {
    return this.parts.sheetAnalytics.slice(organizationId, actor, userScope, query);
  }
  /** PR 521: the finished checks that have a place, for the map card. */
  getAnalyticsPlaces(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, query: ChecklistSheetAnalyticsQuery) {
    return this.parts.sheetAnalytics.places(organizationId, actor, userScope, query);
  }
  /** PR 520: the dashboard layout of the viewer and of the organization. */
  getAnalyticsDashboardLayout(organizationId: string, userId: string) {
    return this.parts.analyticsDashboardLayouts.get(organizationId, userId);
  }
  saveAnalyticsDashboardLayout(organizationId: string, actor: { id: string; roles: readonly string[] }, input: ChecklistAnalyticsDashboardLayoutInput) {
    return this.parts.analyticsDashboardLayouts.save(organizationId, actor, input, () => { throw new ForbiddenException('Only an administrator can set the organization default'); });
  }
  listAnalyticsEmployees(organizationId: string, userScope: Prisma.UserWhereInput, search: string | undefined) {
    return this.parts.analyticsFilters.employees(organizationId, userScope, search);
  }
  /** PR 460: one sheet by criteria, groups, feedback fields or notes (404 for a sheet the viewer may not open). */
  getItemAnalytics(organizationId: string, actor: { id: string; roles: readonly string[] }, userScope: Prisma.UserWhereInput, checklistId: string, query: ChecklistItemAnalyticsQuery) {
    return this.parts.itemAnalytics.items(organizationId, actor, userScope, { checklistId }, query);
  }
  /** PR 463: the current view of the Analytics tab as CSV/XLSX rows. */
  exportAnalytics(organizationId: string, actor: { id: string; roles: readonly string[]; locale?: string | null }, userScope: Prisma.UserWhereInput, query: ChecklistAnalyticsExportQuery) {
    return this.parts.analyticsExport.export(organizationId, actor, userScope, query);
  }
  // ---- Points, percentage and whether every criterion is answered. ----
  computeInstanceScore(...args: Parameters<ChecklistScoring['computeInstanceScore']>) { return this.parts.scoring.computeInstanceScore(...args); }
  getScoreBreakdown(...args: Parameters<ChecklistScoring['getScoreBreakdown']>) { return this.parts.scoring.getScoreBreakdown(...args); }

  // ---- Who sees a sheet's media and who may edit the sheet. ----
  assertCanPlaceInFolder(...args: Parameters<ChecklistSheetAccess['assertCanPlaceInFolder']>) { return this.parts.access.assertCanPlaceInFolder(...args); }
  assertCanEdit(...args: Parameters<ChecklistSheetAccess['assertCanEdit']>) { return this.parts.access.assertCanEdit(...args); }
  assertCanChangeEditAccess(...args: Parameters<ChecklistSheetAccess['assertCanChangeEditAccess']>) { return this.parts.access.assertCanChangeEditAccess(...args); }

  // ---- The cover picture of a sheet. ----
  replaceCover(...args: Parameters<ChecklistCover['replaceCover']>) { return this.parts.cover.replaceCover(...args); }
  removeCover(...args: Parameters<ChecklistCover['removeCover']>) { return this.parts.cover.removeCover(...args); }
  getCoverDownload(...args: Parameters<ChecklistCover['getCoverDownload']>) { return this.parts.cover.getCoverDownload(...args); }
  getCoverFile(...args: Parameters<ChecklistCover['getCoverFile']>) { return this.parts.cover.getCoverFile(...args); }

  // ---- Sheets: listing, creating, settings, copies, templates and removal. ----
  createFromOrgTemplate(...args: Parameters<ChecklistCopy['createFromOrgTemplate']>) { return this.parts.copies.createFromOrgTemplate(...args); }
  listChecklists(...args: Parameters<ChecklistLibrary['listChecklists']>) { return this.parts.library.listChecklists(...args); }
  changesSheetObservers(...args: Parameters<ChecklistLibrary['changesSheetObservers']>) { return this.parts.library.changesSheetObservers(...args); }
  feedbackVisibilityOverrides(...args: Parameters<ChecklistLibrary['feedbackVisibilityOverrides']>) { return this.parts.library.feedbackVisibilityOverrides(...args); }
  getChecklist(...args: Parameters<ChecklistLibrary['getChecklist']>) { return this.parts.library.getChecklist(...args); }
  createChecklist(...args: Parameters<ChecklistLibrary['createChecklist']>) { return this.parts.library.createChecklist(...args); }
  getInputPolicy(...args: Parameters<ChecklistLibrary['getInputPolicy']>) { return this.parts.library.getInputPolicy(...args); }
  getVoiceSettings(...args: Parameters<ChecklistLibrary['getVoiceSettings']>) { return this.parts.library.getVoiceSettings(...args); }
  updateChecklist(...args: Parameters<ChecklistSettingsUpdate['updateChecklist']>) { return this.parts.settings.updateChecklist(...args); }
  copyChecklist(...args: Parameters<ChecklistCopy['copyChecklist']>) { return this.parts.copies.copyChecklist(...args); }
  createFromTemplate(...args: Parameters<ChecklistCopy['createFromTemplate']>) { return this.parts.copies.createFromTemplate(...args); }
  deleteChecklist(...args: Parameters<ChecklistLibrary['deleteChecklist']>) { return this.parts.library.deleteChecklist(...args); }

  // ---- Groups and criteria of a sheet. ----
  listItemGroups(...args: Parameters<ChecklistGroupEditor['listItemGroups']>) { return this.parts.groups.listItemGroups(...args); }
  createItemGroup(...args: Parameters<ChecklistGroupEditor['createItemGroup']>) { return this.parts.groups.createItemGroup(...args); }
  updateItemGroup(...args: Parameters<ChecklistGroupEditor['updateItemGroup']>) { return this.parts.groups.updateItemGroup(...args); }
  deleteItemGroup(...args: Parameters<ChecklistGroupEditor['deleteItemGroup']>) { return this.parts.groups.deleteItemGroup(...args); }
  updateLayout(...args: Parameters<ChecklistGroupEditor['updateLayout']>) { return this.parts.groups.updateLayout(...args); }
  copyItemGroup(...args: Parameters<ChecklistGroupEditor['copyItemGroup']>) { return this.parts.groups.copyItemGroup(...args); }
  listItems(...args: Parameters<ChecklistEditor['listItems']>) { return this.parts.editor.listItems(...args); }
  createItem(...args: Parameters<ChecklistEditor['createItem']>) { return this.parts.editor.createItem(...args); }
  updateItem(...args: Parameters<ChecklistEditor['updateItem']>) { return this.parts.editor.updateItem(...args); }
  applyNoteRuleToScale(...args: Parameters<ChecklistEditor['applyNoteRuleToScale']>) { return this.parts.editor.applyNoteRuleToScale(...args); }
  deleteItem(...args: Parameters<ChecklistEditor['deleteItem']>) { return this.parts.editor.deleteItem(...args); }

  // ---- Reading assigned checks: one, lists, the review queue and their events. ----
  getInstance(...args: Parameters<ChecklistInstanceReader['getInstance']>) { return this.parts.instances.getInstance(...args); }
  listMyInstances(...args: Parameters<ChecklistInstanceReader['listMyInstances']>) { return this.parts.instances.listMyInstances(...args); }
  listInstancesForChecklist(...args: Parameters<ChecklistInstanceReader['listInstancesForChecklist']>) { return this.parts.instances.listInstancesForChecklist(...args); }
  listPendingReview(...args: Parameters<ChecklistInstanceReader['listPendingReview']>) { return this.parts.instances.listPendingReview(...args); }
  searchReviewQueue(...args: Parameters<ChecklistInstanceReader['searchReviewQueue']>) { return this.parts.instances.searchReviewQueue(...args); }
  listEvents(...args: Parameters<ChecklistInstanceReader['listEvents']>) { return this.parts.instances.listEvents(...args); }

  // ---- Recounting a check, signing and finishing it. ----
  finishInstance(...args: Parameters<ChecklistCompletion['finishInstance']>) { return this.parts.completion.finishInstance(...args); }
  finishIncompleteInstance(...args: Parameters<ChecklistCompletion['finishIncompleteInstance']>) { return this.parts.completion.finishIncompleteInstance(...args); }
  refreshScaleSnapshot(...args: Parameters<ChecklistCompletion['refreshScaleSnapshot']>) { return this.parts.completion.refreshScaleSnapshot(...args); }

  // ---- Answering criteria and reviewing the answers. ----
  assertInstanceWritable(...args: Parameters<ChecklistWriteGuard['assertInstanceWritable']>) { return this.parts.guard.assertInstanceWritable(...args); }
  submitItemResult(...args: Parameters<ChecklistAnswers['submitItemResult']>) { return this.parts.answers.submitItemResult(...args); }
  clearItemAnswer(...args: Parameters<ChecklistAnswers['clearItemAnswer']>) { return this.parts.answers.clearItemAnswer(...args); }
  skipItem(...args: Parameters<ChecklistAnswers['skipItem']>) { return this.parts.answers.skipItem(...args); }
  reviewItemResult(...args: Parameters<ChecklistAnswers['reviewItemResult']>) { return this.parts.answers.reviewItemResult(...args); }
  signInstance(...args: Parameters<ChecklistAnswers['signInstance']>) { return this.parts.answers.signInstance(...args); }

  // ---- Photos given as evidence for a criterion. ----
  attachItemPhoto(...args: Parameters<ChecklistItemPhotos['attachItemPhoto']>) { return this.parts.itemPhotos.attachItemPhoto(...args); }
  removeItemPhoto(...args: Parameters<ChecklistItemPhotos['removeItemPhoto']>) { return this.parts.itemPhotos.removeItemPhoto(...args); }
  getItemPhotoDownload(...args: Parameters<ChecklistItemPhotos['getItemPhotoDownload']>) { return this.parts.itemPhotos.getItemPhotoDownload(...args); }
  getItemPhotoFile(...args: Parameters<ChecklistItemPhotos['getItemPhotoFile']>) { return this.parts.itemPhotos.getItemPhotoFile(...args); }

  // ---- Giving a check to a person, free self-checks and naming the reviewer. ----
  assignChecklist(...args: Parameters<ChecklistAssignment['assignChecklist']>) { return this.parts.assignment.assignChecklist(...args); }
  bulkAssignChecklist(...args: Parameters<ChecklistAssignment['bulkAssignChecklist']>) { return this.parts.assignment.bulkAssignChecklist(...args); }
  listFreeChecklists(...args: Parameters<ChecklistFree['listFreeChecklists']>) { return this.parts.free.listFreeChecklists(...args); }
  startFreeChecklist(...args: Parameters<ChecklistFree['startFreeChecklist']>) { return this.parts.free.startFreeChecklist(...args); }
  assignReviewer(...args: Parameters<ChecklistAssignment['assignReviewer']>) { return this.parts.assignment.assignReviewer(...args); }

  // ---- Figures for a manager and their export. ----
  getAnalytics(...args: Parameters<ChecklistManagerAnalytics['getAnalytics']>) { return this.parts.analytics.getAnalytics(...args); }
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
  getManagerAnalytics(...args: Parameters<ChecklistManagerAnalytics['getManagerAnalytics']>) { return this.parts.analytics.getManagerAnalytics(...args); }
  exportManagerAnalytics(...args: Parameters<ChecklistManagerAnalytics['exportManagerAnalytics']>) { return this.parts.analytics.exportManagerAnalytics(...args); }
}
