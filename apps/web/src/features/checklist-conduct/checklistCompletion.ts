import type { TFunction } from 'i18next';
import type {
  ChecklistItemResultSummary,
  ChecklistItemSummary,
  ChecklistScoringMode,
  ChecklistScaleLevel,
} from '../../shared/api/types.js';
import { isNoteRequired, type NoteItem } from './checklistItemNote.js';
import { hasChecklistPhotoEvidence } from './checklistPhotoEvidence.js';

export type ChecklistAnswerState = {
  checked?: boolean;
  scaleLevel?: number | null;
  numberValue?: number | null;
  hasPhoto?: boolean;
  /** PR 415: the explanation (the result's comment). */
  comment?: string | null;
  /** PR 510: a voice recording of the comment stands in for a required explanation. */
  hasVoice?: boolean;
};

export function checklistItemLevels(item: Pick<ChecklistItemSummary, 'scale' | 'answerKind'>, scoringMode: ChecklistScoringMode, levels: ChecklistScaleLevel[] | null): ChecklistScaleLevel[] | null {
  if (item.answerKind === 'number') return null;
  if (item.scale) return item.scale.levels.map((level) => ({ level: level.value, label: level.label, points: level.score, ...(level.color ? { color: level.color } : {}) }));
  return scoringMode === 'scale' ? levels ?? [] : null;
}

export function hasChecklistAnswer(scoringMode: ChecklistScoringMode, answer: ChecklistAnswerState | undefined, item?: Pick<ChecklistItemSummary, 'scale' | 'answerKind'>) {
  if (!answer) return false;
  if (item?.answerKind === 'number') return typeof answer.numberValue === 'number';
  if (item?.scale) return item.scale.levels.some((level) => level.value === answer.scaleLevel);
  return scoringMode === 'scale' ? answer.scaleLevel != null : answer.checked === true;
}

/** PR 415: a required explanation that the answer needs and that is still empty. */
export function isChecklistNoteMissing(
  item: Pick<ChecklistItemSummary, 'scale' | 'answerKind'> & NoteItem,
  scoringMode: ChecklistScoringMode,
  answer: ChecklistAnswerState | undefined,
) {
  return isNoteRequired(item, answer, item.answerKind !== 'number' && (Boolean(item.scale) || scoringMode === 'scale')) && !(answer?.comment ?? '').trim() && answer?.hasVoice !== true;
}

export function isChecklistAnswerComplete(
  item: Pick<ChecklistItemSummary, 'photoRequired' | 'scale' | 'answerKind'> & NoteItem,
  scoringMode: ChecklistScoringMode,
  answer: ChecklistAnswerState | undefined,
) {
  if (!hasChecklistAnswer(scoringMode, answer, item)) return false;
  if (isChecklistNoteMissing(item, scoringMode, answer)) return false;
  return !item.photoRequired || answer?.hasPhoto === true;
}

export function isChecklistRequirementSatisfied(
  item: Pick<ChecklistItemSummary, 'isRequired' | 'photoRequired' | 'scale' | 'answerKind'> & NoteItem,
  scoringMode: ChecklistScoringMode,
  answer: ChecklistAnswerState | undefined,
) {
  if (!hasChecklistAnswer(scoringMode, answer, item)) return !item.isRequired;
  return isChecklistAnswerComplete(item, scoringMode, answer);
}

export function checklistResultToAnswer(result: ChecklistItemResultSummary | undefined, hasVoice = false): ChecklistAnswerState | undefined {
  if (!result) return undefined;
  return {
    ...(hasVoice ? { hasVoice } : {}),
    checked: result.checked,
    scaleLevel: result.scaleLevel,
    numberValue: result.numberValue,
    hasPhoto: hasChecklistPhotoEvidence(result),
    comment: result.comment,
  };
}

export function getRequiredChecklistProgress(
  items: ChecklistItemSummary[],
  results: ChecklistItemResultSummary[],
  scoringMode: ChecklistScoringMode,
  voiceItemIds?: ReadonlySet<string>,
) {
  const requiredItems = items.filter((item) => item.isRequired);
  const resultByItemId = new Map(results.map((result) => [result.itemId, result]));
  const completedRequired = requiredItems.filter((item) =>
    isChecklistAnswerComplete(item, scoringMode, checklistResultToAnswer(resultByItemId.get(item.id), voiceItemIds?.has(item.id))),
  ).length;

  return { completedRequired, requiredCount: requiredItems.length };
}

export function localizeChecklistScaleError(message: string | null, t: TFunction) {
  return message === 'Select a valid level from this criterion’s evaluation scale'
    ? t('checklists.invalidCriterionScale', 'Select a valid level from this criterion’s evaluation scale')
    : message;
}
