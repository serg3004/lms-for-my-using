import { plainText } from '@lms/shared/rich-text';
import type { Appearance } from '@lms/shared/checklist-appearance';
import type { FeedbackLayout } from '@lms/shared/checklist-feedback';
import type { TFunction } from 'i18next';
import type { TaskForm } from '../checklist-tasks/taskForm.js';
import type {
  ChecklistAccessMode,
  ChecklistModuleSettings,
  ChecklistGeolocationPolicy,
  ChecklistInstanceSummary,
  ChecklistItemGroup,
  ChecklistItemSummary,
  ChecklistPreSessionVisibility,
  ChecklistScaleLevel,
  ChecklistScoringMode,
  ChecklistStatus,
  ChecklistSummary,
  ContextField,
  UserSummary,
} from '../../shared/api/types.js';

export * from './previewResult.js';
export * from './scaleDrafts.js';

export const CHECKLIST_STATUSES: ChecklistStatus[] = ['draft', 'published', 'archived'];
export const SCORING_MODES: ChecklistScoringMode[] = ['sum_points', 'all_required', 'scale', 'none'];

export type SaveState = { status: 'idle' } | { status: 'saving' } | { status: 'error'; message: string };

/** An untouched draft: the default title and nothing entered. Safe to discard when the author leaves without typing. */
export function isUntouchedDraft(checklist: ChecklistSummary, defaultTitle: string) {
  return (
    checklist.status === 'draft' &&
    checklist.title === defaultTitle &&
    !(checklist.description ?? '').trim() &&
    checklist.items.length === 0 &&
    (checklist.itemGroups ?? []).length === 0 &&
    (checklist.contextFields ?? []).length === 0
  );
}

export function filterChecklists(checklists: ChecklistSummary[], search: string, statusFilter: 'all' | ChecklistStatus) {
  return checklists.filter((checklist) => {
    if (statusFilter !== 'all' && checklist.status !== statusFilter) return false;
    return !search.trim() || plainText(checklist.title).toLowerCase().includes(search.trim().toLowerCase());
  });
}

export function formatUserName(user: { firstName: string; lastName?: string | null; email: string }) {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
}

export function resolveUserName(users: UserSummary[], userId: string) {
  const user = users.find((candidate) => candidate.id === userId);
  return user ? formatUserName(user) : userId;
}

export function filterAssignableUsers(users: UserSummary[], instances: ChecklistInstanceSummary[]) {
  const activeStatuses = new Set(['assigned', 'in_progress', 'submitted']);
  return users.filter((user) => !instances.some((instance) => instance.userId === user.id && activeStatuses.has(instance.status)));
}

type SettingsForm = {
  title: string;
  description: string;
  scoringMode: ChecklistScoringMode;
  passThreshold: number;
  requiresReview: boolean;
  scaleLevels: ChecklistScaleLevel[];
  defaultLocationCapturePolicy: ChecklistGeolocationPolicy | '';
  preSessionVisibility: ChecklistPreSessionVisibility;
  allowFinishIncomplete: boolean;
  forbidGalleryPhotos: boolean;
  /** PR 511 -- optional so older callers keep `inherit`. */
  dictationMode?: 'inherit' | 'on' | 'off';
  voiceNotesMode?: 'inherit' | 'on' | 'off';
  /** PR 368 -- optional so older callers keep the defaults (feedback on, optional, no sheet-level skip). */
  feedbackEnabled?: boolean;
  feedbackRequired?: boolean;
  feedbackLayout?: FeedbackLayout | null;
  appearance?: Appearance | null;
  allowSkipAll?: boolean;
  showNumbering?: boolean;
  /** PR 437: false hides the sheet's extra pictures when the sheet is filled in. */
  showSheetPhotos?: boolean;
  showPointsToLearner?: boolean; signatureRequired?: boolean; tasks?: TaskForm;
  accessMode: ChecklistAccessMode;
  pinned: boolean;
  /** Left out for people who may not change it (only the creator and admins can). */
  allowEditByAll?: boolean;
  /** PR 397 -- the four override groups kept in the editor (geolocation is `defaultLocationCapturePolicy`). */
  moduleSettings?: ChecklistModuleSettings;
};

function feedbackSettings(form: SettingsForm) {
  return {
    feedbackEnabled: form.feedbackEnabled ?? true,
    ...(form.feedbackLayout !== undefined ? { feedbackLayout: form.feedbackLayout } : {}),
    ...(form.appearance !== undefined ? { appearance: form.appearance } : {}),
    // A required feedback section only exists while the section is shown.
    feedbackRequired: (form.feedbackEnabled ?? true) && (form.feedbackRequired ?? false),
  };
}

function sheetDisplaySettings(form: SettingsForm) {
  return {
    allowSkipAll: form.allowSkipAll ?? false,
    showNumbering: form.showNumbering ?? true,
    showSheetPhotos: form.showSheetPhotos ?? true,
    showPointsToLearner: form.showPointsToLearner ?? false, signatureRequired: form.signatureRequired === true, ...form.tasks,
  };
}

function accessSettings(form: SettingsForm) {
  return {
    accessMode: form.accessMode,
    // Only a free checklist can be pinned; switching the mode back clears the pin in the same save.
    pinned: form.accessMode === 'free' && form.pinned,
    ...(form.allowEditByAll === undefined ? {} : { allowEditByAll: form.allowEditByAll }),
    ...(form.moduleSettings === undefined ? {} : { moduleSettings: form.moduleSettings }),
  };
}

export function buildChecklistSettingsPayload(form: SettingsForm) {
  return {
    title: form.title,
    description: form.description || null,
    scoringMode: form.scoringMode,
    passThreshold: form.passThreshold,
    requiresReview: form.requiresReview,
    scaleLevels: form.scoringMode === 'scale' ? form.scaleLevels : null,
    defaultLocationCapturePolicy: form.defaultLocationCapturePolicy || null,
    preSessionVisibility: form.preSessionVisibility,
    allowFinishIncomplete: form.allowFinishIncomplete,
    forbidGalleryPhotos: form.forbidGalleryPhotos,
    dictationMode: form.dictationMode ?? 'inherit',
    voiceNotesMode: form.voiceNotesMode ?? 'inherit',
    ...feedbackSettings(form),
    ...sheetDisplaySettings(form),
    ...accessSettings(form),
  };
}

export function canAssignChecklist(checklistStatus: ChecklistStatus, assignUserId: string) {
  return checklistStatus === 'published' && assignUserId.trim().length > 0;
}

export function applyItemPatch(items: ChecklistItemSummary[], itemId: string, patch: Partial<ChecklistItemSummary>) {
  return items.map((item) => (item.id === itemId ? { ...item, ...patch } : item));
}

export function removeItemById(items: ChecklistItemSummary[], itemId: string) {
  return items.filter((item) => item.id !== itemId);
}

export function applyScaleLevelPatch(levels: ChecklistScaleLevel[], index: number, patch: Partial<ChecklistScaleLevel>) {
  return levels.map((level, currentIndex) => (currentIndex === index ? { ...level, ...patch } : level));
}

export function appendScaleLevel(levels: ChecklistScaleLevel[]) {
  return [...levels, { level: levels.length + 1, label: '', points: 0 }];
}

export function removeScaleLevelAt(levels: ChecklistScaleLevel[], index: number) {
  return levels.filter((_, currentIndex) => currentIndex !== index);
}

export function createDefaultScale(t: TFunction): ChecklistScaleLevel[] {
  return [0, 25, 50, 75, 100].map((points, index) => ({
    level: index + 1,
    label: t(`admin.checklists.defaultScale.${index + 1}`),
    points,
  }));
}

// ---- PR 296: observation-sheet builder (item groups, context fields) ----

export type GroupedItems = { group: ChecklistItemGroup | null; items: ChecklistItemSummary[] };

/**
 * Buckets items by their group, ordered groups-first (by ChecklistItemGroup.order), then a
 * synthetic "ungrouped" bucket (group: null) for items whose groupId doesn't match any group --
 * always last, so a criterion is never silently dropped from the builder's view.
 */
export function groupItems(items: ChecklistItemSummary[], groups: ChecklistItemGroup[]): GroupedItems[] {
  const byOrder = (a: ChecklistItemSummary, b: ChecklistItemSummary) => a.order - b.order;
  const sortedGroups = [...groups].sort((a, b) => a.order - b.order);
  const buckets: GroupedItems[] = sortedGroups.map((group) => ({ group, items: items.filter((item) => item.groupId === group.id).sort(byOrder) }));
  const groupIds = new Set(groups.map((group) => group.id));
  const ungrouped = items.filter((item) => item.groupId == null || !groupIds.has(item.groupId)).sort(byOrder);
  if (ungrouped.length > 0 || groups.length === 0) buckets.push({ group: null, items: ungrouped });
  return buckets;
}

/**
 * Swaps a criterion with its neighbour within the same group (or the same ungrouped bucket),
 * returning the two {id, order} pairs to persist -- mirrors moveGroup's up/down contract so the
 * builder's group and criterion reordering share one interaction pattern (PR 317).
 */
export function moveItem(items: ChecklistItemSummary[], itemId: string, direction: 'up' | 'down'): Array<{ id: string; order: number }> {
  const target = items.find((item) => item.id === itemId);
  if (!target) return [];
  const siblings = items.filter((item) => (item.groupId ?? null) === (target.groupId ?? null)).sort((a, b) => a.order - b.order);
  const index = siblings.findIndex((item) => item.id === itemId);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= siblings.length) return [];
  const a = siblings[index]!;
  const b = siblings[targetIndex]!;
  return [{ id: a.id, order: b.order }, { id: b.id, order: a.order }];
}

export function applyGroupPatch(groups: ChecklistItemGroup[], groupId: string, patch: Partial<ChecklistItemGroup>) {
  return groups.map((group) => (group.id === groupId ? { ...group, ...patch } : group));
}

/** Swaps a group with its neighbour in the given direction, returning the two {id, order} pairs to persist. */
export function moveGroup(groups: ChecklistItemGroup[], groupId: string, direction: 'up' | 'down'): Array<{ id: string; order: number }> {
  const sorted = [...groups].sort((a, b) => a.order - b.order);
  const index = sorted.findIndex((group) => group.id === groupId);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index === -1 || targetIndex < 0 || targetIndex >= sorted.length) return [];
  const a = sorted[index];
  const b = sorted[targetIndex];
  return [{ id: a.id, order: b.order }, { id: b.id, order: a.order }];
}

export function applyContextFieldPatch(fields: ContextField[], fieldId: string, patch: Partial<ContextField>) {
  return fields.map((field) => (field.id === fieldId ? { ...field, ...patch } : field));
}

export function appendContextField(fields: ContextField[]): ContextField[] {
  return [...fields, { id: crypto.randomUUID(), label: '', type: 'text', required: false, order: fields.length }];
}

export function removeContextFieldById(fields: ContextField[], fieldId: string) {
  return fields.filter((field) => field.id !== fieldId);
}

/** PR 418: moves one element of a flat list; an index outside the list or a move past an edge changes nothing. */
export function moveListItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/** PR 418: the observer screen and the report sort "General information" by `order`, so after a move it is rewritten 0, 1, 2, … by position. */
export function withSequentialOrder(fields: ContextField[]): ContextField[] {
  return fields.map((field, index) => (field.order === index ? field : { ...field, order: index }));
}

export function moveContextField(fields: ContextField[], fieldId: string, direction: 'up' | 'down'): ContextField[] {
  const index = fields.findIndex((field) => field.id === fieldId);
  if (index === -1) return fields;
  const moved = moveListItem(fields, index, direction === 'up' ? index - 1 : index + 1);
  return moved === fields ? fields : withSequentialOrder(moved);
}

export function reorderContextFields(fields: ContextField[], activeId: string, overId: string): ContextField[] {
  const from = fields.findIndex((field) => field.id === activeId);
  const to = fields.findIndex((field) => field.id === overId);
  if (from === -1 || to === -1) return fields;
  const moved = moveListItem(fields, from, to);
  return moved === fields ? fields : withSequentialOrder(moved);
}

/**
 * PR 327: the one "next step" the list offers for a status -- publish a draft, take a published
 * checklist back to draft, restore an archived one as a draft (never straight to published, so it
 * is re-checked by the publish rules). Archiving is a separate, secondary action.
 */
export function checklistStatusAction(status: ChecklistStatus): ChecklistStatus {
  return status === 'draft' ? 'published' : 'draft';
}
