import { useState } from 'react';
import type { TFunction } from 'i18next';
import { ApiClientError } from '../../../shared/apiClient.js';
import {
  applyChecklistItemNoteRule,
  createChecklistItem,
  deleteChecklistItem,
  getChecklist,
  listChecklistItemGroups,
  saveChecklistLayout,
  updateChecklistItem,
} from '../../../shared/api/checklists.js';
import type { ChecklistItemSummary } from '../../../shared/api/types.js';
import { applyItemPatch, moveItem, removeItemById, type SaveState } from '../domain.js';
import { applyLayout, toLayoutPayload, type Layout } from '../layout.js';
import type { SheetRows } from './useSheetRows.js';

/** Saving a new order of criteria and groups made by dragging. */
function useLayoutCommit(checklistId: string, rows: SheetRows, setSaveState: (state: SaveState) => void, t: TFunction) {
  const { items, setItems, itemGroups, setItemGroups } = rows;
  return async function commitLayout(layout: Layout) {
    const previous = { items, groups: itemGroups };
    const next = applyLayout(items, itemGroups, layout);
    setItems(next.items);
    setItemGroups(next.groups);
    try {
      await saveChecklistLayout(checklistId, toLayoutPayload(layout));
    } catch (error) {
      setItems(previous.items);
      setItemGroups(previous.groups);
      const conflict = error instanceof ApiClientError && error.status === 409;
      setSaveState({
        status: 'error',
        message: conflict
          ? t('admin.checklists.dnd.conflict', 'The checklist was changed elsewhere. The latest version is loaded, repeat the move.')
          : t('admin.checklists.dnd.error', 'Unable to save the new order. The previous order is restored.'),
      });
      if (conflict) {
        const [refreshed, groups] = await Promise.all([getChecklist(checklistId), listChecklistItemGroups(checklistId)]);
        setItems(refreshed.items);
        setItemGroups(groups);
      }
    }
  };
}

/** Turning the scale of a criterion on and off, and the window that creates a scale for it. */
function useItemScales({ items, scales }: SheetRows, updateItemLocally: (id: string, patch: Partial<ChecklistItemSummary>) => void, persistItem: (id: string, patch: Partial<ChecklistItemSummary>) => Promise<void>) {
  // PR 343: the criterion whose scale dropdown asked to "Create scale" -- the new scale is assigned to it once saved.
  const [scaleCreateForItemId, setScaleCreateForItemId] = useState<string | null>(null);
  /** PR 414: the scale a criterion gets when its switch is turned on: the organization's "Yes/No" first, else the first active one. */
  const defaultScale = () => scales.find((scale) => scale.isDefault && scale.status === 'active') ?? scales.find((scale) => scale.status === 'active') ?? null;
  async function setItemScaleEnabled(item: ChecklistItemSummary, enabled: boolean) {
    if (!enabled) { updateItemLocally(item.id, { scaleId: null }); await persistItem(item.id, { scaleId: null }); return; }
    const scale = defaultScale();
    if (!scale) { setScaleCreateForItemId(item.id); return; }
    updateItemLocally(item.id, { scaleId: scale.id });
    await persistItem(item.id, { scaleId: scale.id });
  }
  /** "Enable the scale for all criteria" / "Disable it for all": one request per criterion that changes. */
  async function setAllScalesEnabled(enabled: boolean) {
    const scale = enabled ? defaultScale() : null;
    if (enabled && !scale) return;
    for (const item of items.filter((entry) => (enabled ? !entry.scaleId : !!entry.scaleId))) {
      await persistItem(item.id, { scaleId: scale?.id ?? null });
    }
  }
  return { scaleCreateForItemId, setScaleCreateForItemId, setItemScaleEnabled, setAllScalesEnabled };
}

export function useItemActions(checklistId: string, rows: SheetRows, setSaveState: (state: SaveState) => void, t: TFunction) {
  const { items, setItems } = rows;
  const [detailsItemId, setDetailsItemId] = useState<string | null>(null);
  function updateItemLocally(itemId: string, patch: Partial<ChecklistItemSummary>) {
    setItems((prev) => applyItemPatch(prev, itemId, patch));
  }
  async function persistItem(itemId: string, patch: Partial<ChecklistItemSummary>) {
    const updated = await updateChecklistItem(itemId, patch);
    setItems((prev) => applyItemPatch(prev, itemId, updated));
  }
  /** A switch or a box of a criterion: shown at once, then saved. */
  function changeItem(itemId: string, patch: Partial<ChecklistItemSummary>) {
    updateItemLocally(itemId, patch);
    void persistItem(itemId, patch);
  }
  async function addCriterionToGroup(groupId: string | null, patch?: { photoRequired?: boolean; noteRequired?: boolean }) {
    const created = await createChecklistItem(checklistId, { text: t('admin.checklists.newCriterionText', 'New criterion'), points: 10, isRequired: true, photoRequired: false, scaleId: null, ...(groupId ? { groupId } : {}), ...patch });
    setItems((prev) => [...prev, created]);
  }
  async function moveItemDirection(itemId: string, direction: 'up' | 'down') {
    const patches = moveItem(items, itemId, direction);
    if (patches.length === 0) return;
    setItems((prev) => patches.reduce((next, patch) => applyItemPatch(next, patch.id, { order: patch.order }), prev));
    await Promise.all(patches.map((patch) => updateChecklistItem(patch.id, { order: patch.order })));
  }
  async function removeItem(item: ChecklistItemSummary) {
    await deleteChecklistItem(item.id);
    setItems((prev) => removeItemById(prev, item.id));
  }
  /** Saves the explanation rule of one criterion and gives it to every criterion with the same scale. */
  async function applyNoteRuleToAll(target: ChecklistItemSummary, patch: Partial<ChecklistItemSummary>) {
    await persistItem(target.id, patch);
    const { updated } = await applyChecklistItemNoteRule(target.id);
    setItems((prev) => prev.map((entry) => (entry.id !== target.id && entry.scaleId === target.scaleId ? { ...entry, noteRule: patch.noteRule, noteAnswers: patch.noteAnswers, noteRequired: patch.noteRequired } : entry)));
    return updated;
  }
  const scale = useItemScales(rows, updateItemLocally, persistItem);
  const commitLayout = useLayoutCommit(checklistId, rows, setSaveState, t);
  return {
    ...scale, detailsItemId, setDetailsItemId, updateItemLocally, persistItem, changeItem,
    addCriterionToGroup, moveItemDirection, removeItem, applyNoteRuleToAll, commitLayout,
  };
}
