import type { ChecklistItemSummary } from '../../shared/api/types.js';

export type ScaleLevel = { level: number; label: string; description?: string; points?: number; color?: string };

/** The steps of the scale for this criterion, or nothing when it is a yes/no one. */
export function criterionLevels(item: ChecklistItemSummary, scoringMode: string, sheetLevels: ScaleLevel[] | null) {
  if (item.scale) {
    return item.scale.levels.map((level) => ({ key: level.value, label: level.label, description: 'description' in level && typeof level.description === 'string' ? level.description : undefined, points: level.score ?? 0, color: level.color }));
  }
  if (scoringMode !== 'scale' || item.answerKind === 'number') return null;
  return (sheetLevels ?? []).map((level) => ({ key: level.level, label: level.label, description: level.description, points: level.points ?? 0, color: level.color }));
}
