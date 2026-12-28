import type { TFunction } from 'i18next';

import type { ChecklistInstanceSummary, ChecklistItemSummary, ChecklistScaleSummary, ChecklistSummary } from '../../shared/api/types.js';
import { yesNoOptions, type CriterionOption } from '../../shared/CriterionOptions.js';

/** The answers one criterion offers: its own scale, else the sheet's scale, else «Yes / No». */
export function itemOptions(item: ChecklistItemSummary, checklist: ChecklistSummary, scales: ChecklistScaleSummary[], t: TFunction): { options: CriterionOption[]; scale: boolean } {
  const own = item.scale ?? scales.find((scale) => scale.id === item.scaleId) ?? null;
  if (own) return { scale: true, options: own.levels.map((level) => ({ key: level.value, label: level.label, points: ('score' in level ? level.score : undefined) ?? 0, color: level.color })) };
  if (checklist.scoringMode === 'scale') {
    return { scale: true, options: (checklist.scaleLevels ?? []).map((level) => ({ key: level.level, label: level.label, description: level.description, points: level.points ?? 0, color: level.color })) };
  }
  return { scale: false, options: yesNoOptions(t, item.points ?? 1) };
}

export function itemResult(instance: ChecklistInstanceSummary | null, itemId: string) {
  return instance?.results.find((result) => result.itemId === itemId) ?? null;
}

export function selectedKey(instance: ChecklistInstanceSummary | null, itemId: string, scale: boolean) {
  const result = itemResult(instance, itemId);
  if (!result || result.answerState === 'skipped') return null;
  if (scale) return result.scaleLevel;
  if (result.checked) return 1;
  return result.answerState === 'answered' ? 0 : null;
}

export function answered(instance: ChecklistInstanceSummary | null, items: ChecklistItemSummary[]) {
  return items.filter((item) => {
    const result = itemResult(instance, item.id);
    return !!result && (result.answerState ? result.answerState !== 'unanswered' : result.checked || result.scaleLevel !== null);
  }).length;
}
