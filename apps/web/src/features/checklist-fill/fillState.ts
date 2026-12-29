import type { ChecklistItemResultSummary, ChecklistItemSummary, ChecklistScoringMode } from '../../shared/api/types.js';

export type FillState = 'open' | 'done' | 'failed';
type Level = { level: number; points?: number | null };

const given = (value: number | null | undefined) => value !== null && value !== undefined;

function levelState(result: ChecklistItemResultSummary, levels: Level[], scoringMode: ChecklistScoringMode): FillState {
  if (!given(result.scaleLevel)) return 'open';
  const points = levels.map((level) => level.points ?? 0);
  const lowest = Math.min(...points);
  const worst = scoringMode !== 'none' && lowest !== Math.max(...points) && levels.find((level) => level.level === result.scaleLevel)?.points === lowest;
  return worst ? 'failed' : 'done';
}

/** How one criterion stands: not answered, answered well, or a finding (a «no», a number outside its limits, the lowest level). */
export function fillState(item: ChecklistItemSummary, result: ChecklistItemResultSummary | undefined, levels: Level[] | null, scoringMode: ChecklistScoringMode): FillState {
  if (!result || result.answerState === 'unanswered') return 'open';
  if (result.answerState === 'skipped') return 'done';
  const verdict: FillState = result.checked ? 'done' : 'failed';
  if (item.answerKind === 'number') return given(result.numberValue) ? verdict : 'open';
  if (levels) return levelState(result, levels, scoringMode);
  return result.checked || result.answerState === 'answered' ? verdict : 'open';
}
