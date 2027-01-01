import { useEffect, useState } from 'react';
import { listChecklistItemGroups, listChecklistScales } from '../../../shared/api/checklists.js';
import type { ChecklistItemGroup, ChecklistItemSummary, ChecklistScaleSummary, ChecklistSummary } from '../../../shared/api/types.js';

/**
 * Criteria, groups and the organization's scales. Items live in local state so a single keystroke or
 * checkbox click never has to wait on (and get interrupted by) a server round-trip.
 */
export function useSheetRows(checklist: ChecklistSummary) {
  const [items, setItems] = useState<ChecklistItemSummary[]>(checklist.items);
  const [itemGroups, setItemGroups] = useState<ChecklistItemGroup[]>(checklist.itemGroups ?? []);
  const [scales, setScales] = useState<ChecklistScaleSummary[]>([]);
  useEffect(() => {
    listChecklistItemGroups(checklist.id).then(setItemGroups).catch(() => setItemGroups([]));
    listChecklistScales().then(setScales).catch(() => setScales([]));
  }, [checklist.id]);
  async function reloadScales() {
    const result = await listChecklistScales().catch(() => scales);
    setScales(result);
  }
  return { items, setItems, itemGroups, setItemGroups, scales, reloadScales };
}

export type SheetRows = ReturnType<typeof useSheetRows>;
