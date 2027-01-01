import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogService } from '../audit-log/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, MAX_VOICE_NOTE_BYTES, type UploadService } from '../upload/public.js';
import { ChecklistAnalyticsDashboardLayouts } from './checklist-analytics-dashboard-layout.js';
import { ChecklistAnalyticsExport } from './checklist-analytics-export.js';
import { ChecklistAnalyticsFilters } from './checklist-analytics-filter-set.js';
import type { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { ChecklistAnswers } from './checklist-answers.js';
import { ChecklistAssignment } from './checklist-assignment.js';
import { ChecklistBulkActions } from './checklist-bulk-actions.js';
import { ChecklistCompletion } from './checklist-completion.js';
import { ChecklistCopy } from './checklist-copy.js';
import { ChecklistCover } from './checklist-cover.js';
import { ChecklistEditor } from './checklist-editor.js';
import { ChecklistFree } from './checklist-free.js';
import { ChecklistGroupEditor } from './checklist-group-editor.js';
import { ChecklistInstanceReader } from './checklist-instance-reader.js';
import { ChecklistInstanceReport } from './checklist-instance-report.js';
import { ChecklistInstanceTransfer } from './checklist-instance-transfer.js';
import { ChecklistItemAnalytics } from './checklist-item-analytics.js';
import { ChecklistItemPhotos } from './checklist-item-photos.js';
import { ChecklistLibrary } from './checklist-library.js';
import { ChecklistManagerAnalytics } from './checklist-manager-analytics.js';
import { ChecklistOrgTemplates } from './checklist-org-templates.js';
import { ChecklistPublicAccess } from './checklist-public-access.js';
import { ChecklistRecompute } from './checklist-recompute.js';
import { ChecklistResultDeletion } from './checklist-result-deletion.js';
import { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import type { ChecklistScaleService } from './checklist-scale.service.js';
import { ChecklistScoring } from './checklist-scoring.js';
import { ChecklistSettingsUpdate } from './checklist-settings-update.js';
import { ChecklistSheetAccess } from './checklist-sheet-access.js';
import { ChecklistSheetAnalytics } from './checklist-sheet-analytics.js';
import { ChecklistSheetPhotos } from './checklist-sheet-photos.js';
import { ChecklistVoiceNotes } from './checklist-voice-notes.js';
import { ChecklistWriteGuard } from './checklist-write-guard.js';

/** What `ChecklistsService` is made of. The parts are plain classes, not providers. */
export type ChecklistDependencies = {
  prisma: PrismaService;
  uploadService: UploadService;
  auditLog: AuditLogService;
  scaleService: ChecklistScaleService;
  answerSetService: ChecklistAnswerSetService;
};

/** The sheet itself: its library, editor, media, copies and public link. */
function buildSheetParts({ prisma, uploadService, auditLog, scaleService, answerSetService }: ChecklistDependencies) {
  const orgTemplates = new ChecklistOrgTemplates(prisma, auditLog);
  const access = new ChecklistSheetAccess(prisma);
  const cover = new ChecklistCover(prisma, uploadService, auditLog, access);
  const sheetPhotos = new ChecklistSheetPhotos(
    prisma,
    uploadService,
    auditLog,
    (checklistId, organizationId, userId, isPrivileged) => access.assertSheetMediaVisible(checklistId, organizationId, userId, isPrivileged),
    MAX_BUFFERED_UPLOAD_SIZE_BYTES,
  );
  const library = new ChecklistLibrary(access, prisma, answerSetService, auditLog);
  const settings = new ChecklistSettingsUpdate(prisma, answerSetService, auditLog);
  const copies = new ChecklistCopy(prisma, access, orgTemplates, { uploadService, sheetPhotos, auditLog });
  const editor = new ChecklistEditor(prisma, library, scaleService);
  const groups = new ChecklistGroupEditor(prisma, library, auditLog);
  const publicAccess = new ChecklistPublicAccess(prisma, auditLog);
  const bulkActions = new ChecklistBulkActions(prisma, auditLog, {
    setStatus: (id, organizationId, status, actorId) => settings.updateChecklist(id, organizationId, { status }, actorId),
    remove: (id, organizationId, actorId) => library.deleteChecklist(id, organizationId, actorId),
    setFolder: (id, organizationId, folderId, actorId) => settings.updateChecklist(id, organizationId, { folderId }, actorId),
  });
  return { orgTemplates, access, cover, sheetPhotos, library, settings, copies, editor, groups, publicAccess, bulkActions };
}

/** A check given to a person: reading, answering, finishing, evidence and its report. */
function buildCheckParts({ prisma, uploadService, auditLog, answerSetService }: ChecklistDependencies) {
  const runtime = new ChecklistRuntimeReader(answerSetService, prisma);
  const scoring = new ChecklistScoring(prisma, runtime);
  const instances = new ChecklistInstanceReader(prisma, runtime);
  const guard = new ChecklistWriteGuard(prisma);
  const recompute = new ChecklistRecompute(prisma, runtime, scoring, instances);
  const completion = new ChecklistCompletion(prisma, runtime, scoring, recompute, { auditLog, answerSetService });
  const answers = new ChecklistAnswers(prisma, runtime, recompute, guard, { scoring, uploadService, instances });
  const itemPhotos = new ChecklistItemPhotos(prisma, guard, uploadService, recompute, auditLog);
  const assignment = new ChecklistAssignment(prisma, runtime, scoring, auditLog);
  const free = new ChecklistFree(prisma, assignment, auditLog);
  const voiceNotes = new ChecklistVoiceNotes(
    prisma,
    uploadService,
    auditLog,
    {
      assertWritable: (instanceId, organizationId, requesterId, isPrivileged) => guard.assertInstanceWritable(instanceId, organizationId, requesterId, isPrivileged),
      assertReviewable: (instanceId, organizationId) => instances.assertAwaitingReview(instanceId, organizationId),
    },
    MAX_VOICE_NOTE_BYTES,
  );
  const resultDeletion = new ChecklistResultDeletion(prisma, auditLog);
  const instanceTransfer = new ChecklistInstanceTransfer(prisma, auditLog);
  const instanceReport = new ChecklistInstanceReport({
    prisma, auditLog,
    breakdown: (instanceId, organizationId, formula) => scoring.getScoreBreakdown(instanceId, organizationId, formula),
    history: (instanceId, organizationId) => instanceTransfer.history(instanceId, organizationId),
    readPhotoBytes: (key, max) => uploadService.getObjectBytes(key, max),
  });
  return { runtime, scoring, instances, guard, recompute, completion, answers, itemPhotos, assignment, free, voiceNotes, resultDeletion, instanceTransfer, instanceReport };
}

/** Figures over many checks and their export. */
function buildAnalyticsParts({ prisma, auditLog }: ChecklistDependencies) {
  const analyticsFilters = new ChecklistAnalyticsFilters(prisma);
  const analyticsDashboardLayouts = new ChecklistAnalyticsDashboardLayouts(prisma);
  const sheetAnalytics = new ChecklistSheetAnalytics(prisma);
  const itemAnalytics = new ChecklistItemAnalytics(prisma, sheetAnalytics);
  const analyticsExport = new ChecklistAnalyticsExport(sheetAnalytics, itemAnalytics, auditLog);
  const analytics = new ChecklistManagerAnalytics(prisma, auditLog);
  return { analyticsFilters, analyticsDashboardLayouts, sheetAnalytics, itemAnalytics, analyticsExport, analytics };
}

export const buildChecklistParts = (dependencies: ChecklistDependencies) => ({
  ...buildSheetParts(dependencies),
  ...buildCheckParts(dependencies),
  ...buildAnalyticsParts(dependencies),
});

export type ChecklistParts = ReturnType<typeof buildChecklistParts>;
