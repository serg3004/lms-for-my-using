import type { FeedbackAnswerOption } from '@lms/shared/checklist-feedback';
import type { ChecklistAnswerSet, ChecklistInstanceReport } from './types.js';
import type { FolderColor } from '@lms/shared/constants/folder-colors';
import { apiDownloadRequest, apiRequest, uploadChecklistItemPhotoWithProgress } from '../apiClient.js';

import type {
  ChecklistAnalytics,
  ChecklistBulkAction,
  ChecklistBulkResult,
  ChecklistFolder,
  ChecklistFolderBulkResult,
  ChecklistFolderDeleteImpact,
  ChecklistFolderList,
  ChecklistPublicAccessState,
  ChecklistPublicAccessUpdate,
  ChecklistAnalyticsQuery,
  ChecklistInstanceEvent,
  ChecklistTransferCandidate,
  ChecklistTransferHistoryRow,
  ChecklistTransferredAway,
  ChecklistInstanceSummary,
  ChecklistItemGroup,
  ChecklistItemResultSummary,
  ChecklistPhotoSummary,
  ChecklistItemSummary,
  ChecklistReviewQueueQuery,
  ChecklistScaleSummary,
  ChecklistSummary,
  ChecklistWorkplaceSettingsView,
  FreeChecklistSummary,
  PaginatedResponse,
} from './types.js';

function buildQueryString(params: Record<string, unknown>) {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== '');
  return entries.length ? `?${new URLSearchParams(Object.fromEntries(entries.map(([key, value]) => [key, String(value)]))).toString()}` : '';
}

export function listChecklists() {
  return apiRequest<ChecklistSummary[]>('/checklists');
}

export function getChecklist(checklistId: string) {
  return apiRequest<ChecklistSummary>(`/checklists/${encodeURIComponent(checklistId)}`);
}

export function createChecklist(
  organizationId: string,
  input: {
    title: string;
    description?: string;
    scoringMode: string;
    passThreshold: number;
    scaleLevels?: unknown;
    requiresReview: boolean;
    /** PR 409: the open folder; absent or null creates the sheet at the root. */
    folderId?: string | null;
  },
) {
  return apiRequest<ChecklistSummary>('/checklists', {
    method: 'POST',
    body: JSON.stringify({ organizationId, ...input }),
  });
}

export function updateChecklist(checklistId: string, input: Record<string, unknown>) {
  return apiRequest<ChecklistSummary>(`/checklists/${encodeURIComponent(checklistId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function copyChecklist(checklistId: string) {
  return apiRequest<ChecklistSummary>(`/checklists/${encodeURIComponent(checklistId)}/copy`, { method: 'POST' });
}

export type ChecklistTemplateSummary = { key: string; title: string; description: string; groupCount: number; itemCount: number };

export function listChecklistTemplates(locale: string) {
  return apiRequest<{ items: ChecklistTemplateSummary[] }>(`/checklist-templates?locale=${encodeURIComponent(locale)}`);
}

export function createChecklistFromTemplate(templateKey: string, locale: string, folderId?: string | null) {
  return apiRequest<ChecklistSummary>('/checklists/from-template', { method: 'POST', body: JSON.stringify({ templateKey, locale, ...(folderId ? { folderId } : {}) }) });
}

// ---- PR 367: organization templates (administrator manages, builders use) ----
export type ChecklistOrgTemplateSummary = { id: string; title: string; description: string | null; groupCount: number; itemCount: number; createdAt: string; updatedAt: string };

export function listChecklistOrgTemplates() {
  return apiRequest<{ items: ChecklistOrgTemplateSummary[] }>('/checklist-org-templates');
}

export function getChecklistPublicAccess(checklistId: string) {
  return apiRequest<ChecklistPublicAccessState>(`/checklists/${encodeURIComponent(checklistId)}/public-access`);
}

export function updateChecklistPublicAccess(checklistId: string, input: ChecklistPublicAccessUpdate) {
  return apiRequest<ChecklistPublicAccessState>(`/checklists/${encodeURIComponent(checklistId)}/public-access`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function reissueChecklistPublicAccess(checklistId: string) {
  return apiRequest<ChecklistPublicAccessState>(`/checklists/${encodeURIComponent(checklistId)}/public-access/reissue`, { method: 'POST' });
}

export function createChecklistOrgTemplate(sourceChecklistId: string, title?: string) {
  return apiRequest<ChecklistOrgTemplateSummary>('/checklist-org-templates', { method: 'POST', body: JSON.stringify({ sourceChecklistId, ...(title ? { title } : {}) }) });
}

export function updateChecklistOrgTemplate(templateId: string, input: { title?: string; description?: string | null }) {
  return apiRequest<ChecklistOrgTemplateSummary>(`/checklist-org-templates/${encodeURIComponent(templateId)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteChecklistOrgTemplate(templateId: string) {
  return apiRequest<{ id: string }>(`/checklist-org-templates/${encodeURIComponent(templateId)}`, { method: 'DELETE' });
}

export function createChecklistFromOrgTemplate(templateId: string, folderId?: string | null) {
  return apiRequest<ChecklistSummary>('/checklists/from-org-template', { method: 'POST', body: JSON.stringify({ templateId, ...(folderId ? { folderId } : {}) }) });
}

// ---- PR 367: administrator-only deletion of finished results ----
export type DeletedChecklistResult = {
  id: string; deletedAt: string; reason: string; restorableUntil: string; percentage: number; passed: boolean; completedAt: string | null;
  checklist: { id: string; title: string };
  user: { id: string; firstName: string; lastName: string; email: string };
};

export function deleteChecklistResult(instanceId: string, reason: string) {
  return apiRequest<{ id: string; deletedAt: string; restorableUntil: string }>(`/checklist-instances/${encodeURIComponent(instanceId)}/result`, { method: 'DELETE', body: JSON.stringify({ reason }) });
}

export function restoreChecklistResult(instanceId: string) {
  return apiRequest<{ id: string }>(`/checklist-instances/${encodeURIComponent(instanceId)}/result/restore`, { method: 'POST' });
}

export function listDeletedChecklistResults() {
  return apiRequest<{ items: DeletedChecklistResult[] }>('/checklist-instances/deleted-results');
}

export function deleteChecklist(checklistId: string) {
  return apiRequest<void>(`/checklists/${encodeURIComponent(checklistId)}`, { method: 'DELETE' });
}

/** PR 394: one action over many sheets; the response lists what happened to each id. */
export function bulkChecklistAction(action: ChecklistBulkAction, ids: string[], folderId?: string | null) {
  return apiRequest<ChecklistBulkResult>('/checklists/bulk', { method: 'POST', body: JSON.stringify({ action, ids, ...(action === 'move' ? { folderId: folderId ?? null } : {}) }) });
}

/** PR 396: the folder tree. Older or mocked servers may answer without `folders`; that reads as no folders. */
export async function listChecklistFolders(): Promise<ChecklistFolderList> {
  const response = await apiRequest<Partial<ChecklistFolderList> | null>('/checklist-folders');
  return { folders: Array.isArray(response?.folders) ? response.folders : [], checklistCount: response?.checklistCount ?? 0 };
}

/** PR 410: moves (to `parentId`, null = the root) or deletes several folders in one request; partial success. */
export function bulkChecklistFolderAction(action: 'move' | 'delete', ids: string[], parentId?: string | null) {
  return apiRequest<ChecklistFolderBulkResult>('/checklist-folders/bulk', { method: 'POST', body: JSON.stringify({ action, ids, ...(action === 'move' ? { parentId: parentId ?? null } : {}) }) });
}

export type ChecklistFolderInput = { name?: string; parentId?: string | null; visibleToStaff?: boolean; accessRoles?: string[]; color?: FolderColor; sharedUserIds?: string[] };

export function createChecklistFolder(input: ChecklistFolderInput & { name: string }) {
  return apiRequest<ChecklistFolder>('/checklist-folders', { method: 'POST', body: JSON.stringify(input) });
}

/** PR 515: staff of the organization a folder can be opened to by name. */
export function searchChecklistFolderShareCandidates(search: string) {
  return apiRequest<Array<{ id: string; name: string }>>(`/checklist-folders/share-candidates?search=${encodeURIComponent(search)}`);
}

export function updateChecklistFolder(folderId: string, input: ChecklistFolderInput) {
  return apiRequest<ChecklistFolder>(`/checklist-folders/${encodeURIComponent(folderId)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function getChecklistFolderDeleteImpact(folderId: string) {
  return apiRequest<ChecklistFolderDeleteImpact>(`/checklist-folders/${encodeURIComponent(folderId)}/delete-impact`);
}

export function deleteChecklistFolder(folderId: string) {
  return apiRequest<ChecklistFolderDeleteImpact>(`/checklist-folders/${encodeURIComponent(folderId)}`, { method: 'DELETE' });
}

export function createChecklistItem(
  checklistId: string,
  input: { text: string; points: number; isRequired: boolean; photoRequired: boolean; noteRequired?: boolean; scaleId?: string | null; groupId?: string },
) {
  return apiRequest<ChecklistItemSummary>(`/checklists/${encodeURIComponent(checklistId)}/items`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** PR 457: copy the explanation rule of this criterion to the other criteria of the sheet with the same scale. */
export function applyChecklistItemNoteRule(itemId: string) {
  return apiRequest<{ updated: number }>(`/checklist-items/${encodeURIComponent(itemId)}/apply-note-rule`, { method: 'POST' });
}

export function updateChecklistItem(itemId: string, input: Record<string, unknown>) {
  return apiRequest<ChecklistItemSummary>(`/checklist-items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteChecklistItem(itemId: string) {
  return apiRequest<void>(`/checklist-items/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
}

// ---- Item groups (PR 296 observation-sheet builder) ----

export function listChecklistItemGroups(checklistId: string) {
  return apiRequest<ChecklistItemGroup[]>(`/checklists/${encodeURIComponent(checklistId)}/groups`);
}

export function createChecklistItemGroup(checklistId: string, input: { title?: string } = {}) {
  return apiRequest<ChecklistItemGroup>(`/checklists/${encodeURIComponent(checklistId)}/groups`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateChecklistItemGroup(groupId: string, input: { title?: string; order?: number }) {
  return apiRequest<ChecklistItemGroup>(`/checklist-item-groups/${encodeURIComponent(groupId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteChecklistItemGroup(groupId: string, items: 'delete' | 'keep') {
  return apiRequest<{ deletedItems: number; keptItems: number }>(`/checklist-item-groups/${encodeURIComponent(groupId)}?items=${items}`, { method: 'DELETE' });
}

export function saveChecklistLayout(checklistId: string, layout: { groups: Array<{ id: string; itemIds: string[] }>; ungroupedItemIds: string[] }) {
  return apiRequest<{ groups: number; items: number }>(`/checklists/${encodeURIComponent(checklistId)}/layout`, {
    method: 'PUT',
    body: JSON.stringify(layout),
  });
}

export function copyChecklistItemGroup(groupId: string) {
  return apiRequest<ChecklistItemGroup>(`/checklist-item-groups/${encodeURIComponent(groupId)}/copy`, { method: 'POST' });
}

// ---- Reusable evaluation scale library (PR 293) ----

export function getChecklistScale(scaleId: string) {
  return apiRequest<ChecklistScaleSummary>(`/checklist-scales/${encodeURIComponent(scaleId)}`);
}

export function listChecklistScales() {
  return apiRequest<ChecklistScaleSummary[]>('/checklist-scales');
}

type ScaleNoteInput = { noteRule?: 'off' | 'on_answers'; noteAnswers?: string[]; noteRequired?: boolean };

export function createChecklistScale(input: { name: string; levels: { value: number; label: string; score: number }[] } & ScaleNoteInput) {
  return apiRequest<ChecklistScaleSummary>('/checklist-scales', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateChecklistScale(scaleId: string, input: { name?: string; levels?: { value: number; label: string; score: number }[] } & ScaleNoteInput) {
  return apiRequest<ChecklistScaleSummary>(`/checklist-scales/${encodeURIComponent(scaleId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteChecklistScale(scaleId: string) {
  return apiRequest<void>(`/checklist-scales/${encodeURIComponent(scaleId)}`, { method: 'DELETE' });
}

export function copyChecklistScale(scaleId: string, name?: string) {
  return apiRequest<ChecklistScaleSummary>(`/checklist-scales/${encodeURIComponent(scaleId)}/copy`, {
    method: 'POST',
    body: JSON.stringify(name ? { name } : {}),
  });
}

export function archiveChecklistScale(scaleId: string) {
  return apiRequest<ChecklistScaleSummary>(`/checklist-scales/${encodeURIComponent(scaleId)}/archive`, { method: 'POST' });
}

export function assignChecklist(checklistId: string, userId: string, dueAt?: string) {
  return apiRequest<ChecklistInstanceSummary>(`/checklists/${encodeURIComponent(checklistId)}/instances`, {
    method: 'POST',
    body: JSON.stringify({ userId, dueAt }),
  });
}

export type BulkChecklistTarget =
  | { type: 'user'; id: string }
  | { type: 'group'; id: string }
  | { type: 'manager_team' };

export type BulkChecklistAssignmentResult = {
  created: number;
  skippedActive: number;
  resolvedRecipients: number;
  recipientCount: number;
};

export function bulkAssignChecklist(checklistId: string, targets: BulkChecklistTarget[], dueAt?: string) {
  return apiRequest<BulkChecklistAssignmentResult>(`/checklists/${encodeURIComponent(checklistId)}/instances/bulk`, {
    method: 'POST',
    body: JSON.stringify({ targets, dueAt }),
  });
}

export function listInstancesForChecklist(checklistId: string) {
  return apiRequest<ChecklistInstanceSummary[]>(`/checklists/${encodeURIComponent(checklistId)}/instances`);
}

export function listFreeChecklists() {
  return apiRequest<FreeChecklistSummary[]>('/checklists/free');
}

export function startFreeChecklist(checklistId: string, workplaceToken?: string) { // the token of a workplace code opens its check-list without an assignment
  return apiRequest<ChecklistInstanceSummary>(`/checklists/${encodeURIComponent(checklistId)}/start`, { method: 'POST', ...(workplaceToken ? { body: JSON.stringify({ workplaceToken }) } : {}) });
}

export function listMyChecklistInstances() {
  return apiRequest<ChecklistInstanceSummary[]>('/checklist-instances/mine');
}

export function searchChecklistReviewQueue(query: ChecklistReviewQueueQuery = {}) {
  return apiRequest<PaginatedResponse<ChecklistInstanceSummary>>(`/checklist-instances/review-queue${buildQueryString(query)}`);
}

export function assignChecklistReviewer(instanceId: string, reviewerId: string | null) {
  return apiRequest<ChecklistInstanceSummary>(`/checklist-instances/${encodeURIComponent(instanceId)}/reviewer`, {
    method: 'PATCH',
    body: JSON.stringify({ reviewerId }),
  });
}

export function listChecklistInstanceEvents(instanceId: string) {
  return apiRequest<ChecklistInstanceEvent[]>(`/checklist-instances/${encodeURIComponent(instanceId)}/events`);
}

export function getChecklistAnalytics(query: ChecklistAnalyticsQuery = {}) {
  return apiRequest<ChecklistAnalytics>(`/checklists/analytics${buildQueryString(query)}`);
}

export function getChecklistInstance(instanceId: string) {
  return apiRequest<ChecklistInstanceSummary>(`/checklist-instances/${encodeURIComponent(instanceId)}`);
}

/** PR 477: colleagues an unfinished self-filled check may be handed to, hand it over, and the checks the user handed away. */
export function listChecklistTransferCandidates(instanceId: string) {
  return apiRequest<ChecklistTransferCandidate[]>(`/checklist-instances/${encodeURIComponent(instanceId)}/transfer-candidates`);
}
export function transferChecklistInstance(instanceId: string, input: { toUserId: string; note?: string; expectedUpdatedAt?: string }) {
  return apiRequest<{ id: string; userId: string }>(`/checklist-instances/${encodeURIComponent(instanceId)}/transfer`, { method: 'POST', body: JSON.stringify(input) });
}
export function listChecklistTransferHistory(instanceId: string) {
  return apiRequest<ChecklistTransferHistoryRow[]>(`/checklist-instances/${encodeURIComponent(instanceId)}/transfers`);
}
export function listChecklistsTransferredFromMe() {
  return apiRequest<ChecklistTransferredAway[]>('/checklist-instances/transferred-from-me');
}

/** PR 406б: the explicit "Finish the check" of a self-filled sheet. */
export function finishChecklistInstance(instanceId: string) {
  return apiRequest<ChecklistInstanceSummary>(`/checklist-instances/${encodeURIComponent(instanceId)}/finish`, { method: 'POST' });
}

export function submitChecklistItemResult(
  instanceId: string,
  itemId: string,
  input: { checked?: boolean; scaleLevel?: number; numberValue?: number; photoUrl?: string; comment?: string },
) {
  return apiRequest<ChecklistInstanceSummary>(
    `/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

/** PR 425: takes an answer back; the criterion becomes "not answered" again (photo and comment stay). */
export function clearChecklistItemAnswer(instanceId: string, itemId: string) {
  return apiRequest<ChecklistInstanceSummary>(
    `/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}/answer`,
    { method: 'DELETE' },
  );
}

export function skipChecklistItem(instanceId: string, itemId: string, input: { comment?: string } = {}) {
  return apiRequest<ChecklistInstanceSummary>(
    `/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}/skip`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function uploadChecklistItemPhoto(instanceId: string, itemId: string, file: File) {
  return uploadChecklistItemPhotoWithProgress(instanceId, itemId, file, () => undefined) as Promise<ChecklistInstanceSummary>;
}

export function getChecklistItemPhotoUrl(instanceId: string, itemId: string) {
  return apiRequest<{ url: string; expiresIn: number }>(
    `/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}/photo`,
  );
}

/** PR 400: the photo itself (the browser cannot reach the storage, so the API serves it). */
export async function getChecklistItemPhotoBlob(instanceId: string, itemId: string) {
  return (await apiDownloadRequest(`/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}/photo/file`)).blob;
}

/** PR 406а: removes the photo of one criterion while the sheet is still open; the answer stays. */
export function removeChecklistItemPhoto(instanceId: string, itemId: string) {
  return apiRequest<ChecklistInstanceSummary>(
    `/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}/photo`,
    { method: 'DELETE' },
  );
}

export function reviewChecklistItemResult(
  instanceId: string,
  itemId: string,
  input: { status: 'approved' | 'rejected'; comment?: string },
) {
  return apiRequest<ChecklistInstanceSummary>(
    `/checklist-instances/${encodeURIComponent(instanceId)}/items/${encodeURIComponent(itemId)}/review`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

// ---- Workplace-training module settings (PR 286) ----

export function getChecklistWorkplaceSettings() {
  return apiRequest<ChecklistWorkplaceSettingsView>('/checklists/workplace-settings');
}

export function updateChecklistWorkplaceSettings(input: {
  moduleEnabled?: boolean;
  highPerformanceThreshold?: number;
  lowThreshold?: number | null;
  resultColorLow?: string | null;
  resultColorMid?: string | null;
  resultColorHigh?: string | null;
  defaultGeolocationPolicy?: ChecklistWorkplaceSettingsView['defaultGeolocationPolicy'];
  feedbackVisibility?: ChecklistWorkplaceSettingsView['feedbackVisibility'];
  observerEligibility?: ChecklistWorkplaceSettingsView['observerEligibility'];
  observerRoles?: ChecklistWorkplaceSettingsView['observerRoles'];
  observerUserIds?: string[];
}) {
  return apiRequest<ChecklistWorkplaceSettingsView>('/checklists/workplace-settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type { ChecklistItemResultSummary };

// PR 355: checklist cover image. The server keeps the file private and hands out a short-lived URL.
export function uploadChecklistCover(checklistId: string, file: File) {
  const body = new FormData();
  body.append('file', file);
  return apiRequest<{ id: string; coverUpdatedAt: string | null }>(`/checklists/${encodeURIComponent(checklistId)}/cover`, { method: 'POST', body });
}

export function deleteChecklistCover(checklistId: string) {
  return apiRequest<{ id: string; coverUpdatedAt: string | null }>(`/checklists/${encodeURIComponent(checklistId)}/cover`, { method: 'DELETE' });
}

/** PR 400: the cover itself; `getChecklistCoverUrl` below stays for API clients, the page does not use it. */
export async function getChecklistCoverBlob(checklistId: string) {
  return (await apiDownloadRequest(`/checklists/${encodeURIComponent(checklistId)}/cover/file`)).blob;
}

export function getChecklistCoverUrl(checklistId: string) {
  return apiRequest<{ url: string; expiresIn: number }>(`/checklists/${encodeURIComponent(checklistId)}/cover`);
}

// PR 421: extra pictures of a sheet (up to 6).
export function uploadChecklistPhoto(checklistId: string, file: File, caption = '') {
  const body = new FormData();
  body.append('file', file);
  if (caption) body.append('caption', caption);
  return apiRequest<ChecklistPhotoSummary>(`/checklists/${encodeURIComponent(checklistId)}/photos`, { method: 'POST', body });
}
export const updateChecklistPhotoCaption = (checklistId: string, photoId: string, caption: string) =>
  apiRequest<ChecklistPhotoSummary>(`/checklists/${encodeURIComponent(checklistId)}/photos/${encodeURIComponent(photoId)}`, { method: 'PATCH', body: JSON.stringify({ caption }) });
export const reorderChecklistPhotos = (checklistId: string, ids: string[]) =>
  apiRequest<ChecklistPhotoSummary[]>(`/checklists/${encodeURIComponent(checklistId)}/photos/order`, { method: 'PUT', body: JSON.stringify({ ids }) });
export const deleteChecklistPhoto = (checklistId: string, photoId: string) =>
  apiRequest<void>(`/checklists/${encodeURIComponent(checklistId)}/photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' });
export async function getChecklistPhotoBlob(checklistId: string, photoId: string) {
  return (await apiDownloadRequest(`/checklists/${encodeURIComponent(checklistId)}/photos/${encodeURIComponent(photoId)}/file`)).blob;
}

export const listChecklistAnswerSets = () => apiRequest<ChecklistAnswerSet[]>('/checklist-answer-sets');
export const getChecklistAnswerSet = (id: string) => apiRequest<ChecklistAnswerSet>(`/checklist-answer-sets/${encodeURIComponent(id)}`);
export const saveChecklistAnswerSet = (id: string | null, value: { name: string; options: FeedbackAnswerOption[] }) => apiRequest<ChecklistAnswerSet>(id ? `/checklist-answer-sets/${encodeURIComponent(id)}` : '/checklist-answer-sets', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(value) });
export const copyChecklistAnswerSet = (id: string, name: string) => apiRequest<ChecklistAnswerSet>(`/checklist-answer-sets/${encodeURIComponent(id)}/copy`, { method: 'POST', body: JSON.stringify({ name }) });
export const archiveChecklistAnswerSet = (id: string) => apiRequest<ChecklistAnswerSet>(`/checklist-answer-sets/${encodeURIComponent(id)}/archive`, { method: 'POST' });
export const deleteChecklistAnswerSet = (id: string) => apiRequest<void>(`/checklist-answer-sets/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** PR 478: the filled-in sheet as a report (before completion without points) and its PDF. */
export function getChecklistInstanceReport(instanceId: string) {
  return apiRequest<ChecklistInstanceReport>(`/checklist-instances/${encodeURIComponent(instanceId)}/report`);
}

export function downloadChecklistInstanceReportPdf(instanceId: string) {
  return apiDownloadRequest(`/checklist-instances/${encodeURIComponent(instanceId)}/report.pdf`, 60_000);
}

/** PR 510: voice recordings of a comment. Never carries the storage key; the sound itself comes only through the API. */
/** PR 512: where a recording belongs; `field` names the closing text of a session summary. */
export type ChecklistVoiceKind = { place: 'answer' | 'reviewer_comment' | 'summary'; field?: 'strengths' | 'developmentAreas' | 'nextSteps' };
export type ChecklistVoiceNote = { id: string; itemId: string | null; place: 'answer' | 'reviewer_comment' | 'summary'; field?: string | null; durationMs: number; sizeBytes: number; createdBy: string; createdAt: string };
const voiceBase = (instanceId: string) => `/checklist-instances/${encodeURIComponent(instanceId)}/voice-notes`;
/** PR 511: dictation and voice as one check should offer them (organization policy combined with the checklist's mode). */
export type ChecklistVoiceSettings = { dictation: boolean; voiceNotes: boolean; maxSeconds: number; perComment: number };
export const getChecklistVoiceSettings = (instanceId: string) => apiRequest<ChecklistVoiceSettings>(`/checklist-instances/${encodeURIComponent(instanceId)}/voice-settings`);
export const listChecklistVoiceNotes = (instanceId: string) => apiRequest<ChecklistVoiceNote[]>(voiceBase(instanceId));
export function uploadChecklistVoiceNote(instanceId: string, itemId: string | null, blob: Blob, durationMs: number, replaceId?: string, kind?: ChecklistVoiceKind) {
  const form = new FormData();
  form.append('durationMs', String(Math.round(durationMs)));
  if (replaceId) form.append('replaceId', replaceId);
  if (kind) { form.append('place', kind.place); if (kind.field) form.append('field', kind.field); }
  form.append('file', blob, 'voice');
  const base = `/checklist-instances/${encodeURIComponent(instanceId)}`;
  return apiRequest<ChecklistVoiceNote>(itemId ? `${base}/items/${encodeURIComponent(itemId)}/voice-notes` : `${base}/voice-notes`, { method: 'POST', body: form });
}
export async function getChecklistVoiceNoteBlob(instanceId: string, noteId: string) {
  return (await apiDownloadRequest(`${voiceBase(instanceId)}/${encodeURIComponent(noteId)}/file`)).blob;
}
export const removeChecklistVoiceNote = (instanceId: string, noteId: string) =>
  apiRequest<void>(`${voiceBase(instanceId)}/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
