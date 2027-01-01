import type { ChecklistItemResultSummary, ChecklistItemSummary } from '../../shared/api/types.js';
import type { Measure } from '../../shared/NumberAnswer.js';

/** The number field of a criterion, or nothing for an ordinary one. The server computes the mark itself. */
export function measureOf(item: ChecklistItemSummary, result: ChecklistItemResultSummary | undefined, save: (input: { numberValue: number; checked: boolean }) => void): Measure | undefined {
  if (item.answerKind !== 'number') return undefined;
  return { min: item.numberMin, max: item.numberMax, unit: item.unit, value: result?.numberValue ?? null, onSave: (numberValue, checked) => save({ numberValue, checked }) };
}
