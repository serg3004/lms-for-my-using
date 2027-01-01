import type { Dispatch, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { ChecklistScaleLevel } from '../../../shared/api/types.js';
import { useFlatListDnd } from '../ChecklistSortable.js';
import { appendScaleLevel, applyScaleLevelPatch, moveListItem, removeScaleLevelAt } from '../domain.js';

/** The sheet's own scale; it is part of the settings draft, so a change is saved with the other settings. */
export function useScaleLevels(levels: ChecklistScaleLevel[], setLevels: Dispatch<SetStateAction<ChecklistScaleLevel[]>>, t: TFunction) {
  const nameOf = (index: number) => levels[index]?.label || String(index + 1);
  /** PR 418: the `level` number is the level's identity (answers refer to it) and stays with its row. */
  const move = (from: number, to: number) => setLevels((prev) => moveListItem(prev, from, to));
  const dnd = useFlatListDnd({ ids: levels.map((_, index) => String(index)), nameOf: (id) => nameOf(Number(id)), onMove: move, t });
  return {
    levels, dnd, nameOf, move,
    update: (index: number, patch: Partial<ChecklistScaleLevel>) => setLevels((prev) => applyScaleLevelPatch(prev, index, patch)),
    add: () => setLevels((prev) => appendScaleLevel(prev)),
    remove: (index: number) => setLevels((prev) => removeScaleLevelAt(prev, index)),
  };
}
