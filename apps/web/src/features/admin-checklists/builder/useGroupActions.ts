import { useState } from 'react';
import type { TFunction } from 'i18next';
import { apiErrorText } from '../../../shared/apiValidationMessage.js';
import {
  copyChecklistItemGroup,
  createChecklistItemGroup,
  deleteChecklistItemGroup,
  getChecklist,
  updateChecklistItemGroup,
} from '../../../shared/api/checklists.js';
import type { ChecklistItemGroup } from '../../../shared/api/types.js';
import { applyGroupPatch, moveGroup, type SaveState } from '../domain.js';
import type { SheetRows } from './useSheetRows.js';

export function useGroupActions(checklistId: string, rows: SheetRows, setSaveState: (state: SaveState) => void, t: TFunction) {
  const { items, setItems, itemGroups, setItemGroups } = rows;
  const [groupToDelete, setGroupToDelete] = useState<ChecklistItemGroup | null>(null);
  const [keepItems, setKeepItems] = useState(false);
  async function addGroup() {
    const created = await createChecklistItemGroup(checklistId, { title: t('admin.checklists.newGroupTitle', 'New group') });
    setItemGroups((prev) => [...prev, created]);
  }
  async function persistGroupTitle(groupId: string, title: string) {
    const updated = await updateChecklistItemGroup(groupId, { title });
    setItemGroups((prev) => applyGroupPatch(prev, groupId, updated));
  }
  async function moveGroupDirection(groupId: string, direction: 'up' | 'down') {
    const patches = moveGroup(itemGroups, groupId, direction);
    if (patches.length === 0) return;
    setItemGroups((prev) => patches.reduce((next, patch) => applyGroupPatch(next, patch.id, { order: patch.order }), prev));
    await Promise.all(patches.map((patch) => updateChecklistItemGroup(patch.id, { order: patch.order })));
  }
  async function confirmDeleteGroup(group: ChecklistItemGroup, keep: boolean) {
    try {
      await deleteChecklistItemGroup(group.id, keep ? 'keep' : 'delete');
      setItemGroups((prev) => prev.filter((entry) => entry.id !== group.id));
      setItems((prev) => (keep
        ? prev.map((item) => (item.groupId === group.id ? { ...item, groupId: null } : item))
        : prev.filter((item) => item.groupId !== group.id)));
    } catch (error) {
      setSaveState({ status: 'error', message: apiErrorText(error, t('admin.checklists.groupDeleteError', 'Unable to delete the group.')) });
    }
  }
  async function copyGroup(groupId: string) {
    const newGroup = await copyChecklistItemGroup(groupId);
    setItemGroups((prev) => [...prev, newGroup]);
    // The copy endpoint duplicates the group's items server-side too -- re-fetch this checklist's
    // items so the copies show up locally (no per-group items endpoint exists to fetch just them).
    const refreshed = await getChecklist(checklistId);
    setItems(refreshed.items);
  }
  return {
    groupToDelete, keepItems, setKeepItems,
    deletedCount: items.filter((item) => item.groupId === groupToDelete?.id).length,
    askDeleteGroup(group: ChecklistItemGroup) { setKeepItems(false); setGroupToDelete(group); },
    cancelDeleteGroup: () => setGroupToDelete(null),
    deleteAskedGroup() {
      const target = groupToDelete;
      setGroupToDelete(null);
      if (target) void confirmDeleteGroup(target, keepItems);
    },
    addGroup, persistGroupTitle, moveGroupDirection, copyGroup,
  };
}
