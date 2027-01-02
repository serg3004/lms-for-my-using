import { checklistItemLevels, isChecklistNoteMissing, isChecklistRequirementSatisfied, type ChecklistAnswerState } from '../checklist-conduct/checklistCompletion.js';
import type { ChecklistItemSummary, ChecklistScaleLevel, ChecklistScoringMode } from '../../shared/api/types.js';

export type PreviewAnswer = ChecklistAnswerState & { answered?: boolean; skipped?: boolean };

/** How a preview judges the answers: the pass mark, whether any criterion may be skipped, and whether only given answers count. */
type PreviewRules = { passThreshold: number; allowSkipAll?: boolean; answeredOnly?: boolean };

/** PR 424: criteria that keep a preview from finishing; the same rule that decides `allAnswered` in a partial preview. */
export function previewUnfinishedItems(
  items: ChecklistItemSummary[],
  scoringMode: ChecklistScoringMode,
  scaleLevels: ChecklistScaleLevel[],
  answers: Record<string, PreviewAnswer>,
  allowSkipAll = false,
) {
  return items.filter((item) => {
    const answer = answers[item.id];
    if (answer?.skipped && (allowSkipAll || item.allowSkip)) return false;
    const levels = checklistItemLevels(item, scoringMode, scaleLevels);
    const answered = levels !== null ? levels.some((level) => level.level === answer?.scaleLevel) : answer?.answered === true || answer?.checked === true;
    return !(answered && (!item.photoRequired || answer?.hasPhoto === true) && !isChecklistNoteMissing(item, scoringMode, answer));
  });
}

export function computePreviewResult(
  items: ChecklistItemSummary[],
  scoringMode: ChecklistScoringMode,
  scaleLevels: ChecklistScaleLevel[],
  answers: Record<string, PreviewAnswer>,
  rules: PreviewRules,
) {
  const { passThreshold, allowSkipAll = false, answeredOnly = false } = rules;
  // Keep the existing weighted scoring formula; partial previews show the percentage
  // of explicitly answered criteria, not zeroes for answers the observer has not given.
  const eligible = items.filter((item) => !(answers[item.id]?.skipped && (allowSkipAll || item.allowSkip)));
  const answered = eligible.filter((item) => {
    const levels = checklistItemLevels(item, scoringMode, scaleLevels);
    return levels !== null ? levels.some((level) => level.level === answers[item.id]?.scaleLevel)
      : answers[item.id]?.answered === true || answers[item.id]?.checked === true;
  });
  let totalScore = 0;
  let maxScore = 0;
  for (const item of (scoringMode === 'none' ? [] : answeredOnly ? answered : eligible)) {
    const levels = checklistItemLevels(item, scoringMode, scaleLevels);
    const weight = item.weight ?? 1;
    if (levels !== null) {
      maxScore += weight * levels.reduce((max, level) => Math.max(max, level.points ?? 0), 0);
      totalScore += weight * (levels.find((level) => level.level === answers[item.id]?.scaleLevel)?.points ?? 0);
    } else {
      const maximum = scoringMode === 'all_required' ? 1 : item.points ?? 0;
      maxScore += maximum * weight;
      totalScore += answers[item.id]?.checked ? maximum * weight : 0;
    }
  }
  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
  const allAnswered = items.length > 0 && (answeredOnly
    ? previewUnfinishedItems(items, scoringMode, scaleLevels, answers, allowSkipAll).length === 0
    : eligible.every((item) => isChecklistRequirementSatisfied(item, scoringMode, answers[item.id])));
  return { totalScore, maxScore, percentage, passed: allAnswered && (scoringMode === 'none' || percentage >= passThreshold), allAnswered };
}
