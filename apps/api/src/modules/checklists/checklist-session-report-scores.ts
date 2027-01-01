import { checklistNumbers } from '@lms/shared/checklist-numbering';

import { DEFAULT_LEVEL_COLORS, defaultLevelColor, highlightStyle, type HighlightStyle } from './checklist-colors.js';
import { numberLabel } from './checklist-number-answer.js';
import { performanceBand } from './checklist-performance-band.js';
import type { Breakdown, ReportVoiceNote, ReportVoiceStat, SessionReportInput } from './checklist-session-report.types.js';

// The criteria and groups of a report: their numbers, points, level, colour and recordings.

type Checklist = Breakdown['checklist'];
type Row = Breakdown['rows'][number];
type GroupTotals = { earned: number; max: number; count: number };

const round2 = (value: number) => Math.round(value * 100) / 100;
const percentOf = (earned: number, max: number) => (max > 0 ? Math.round((earned / max) * 100) : null);

export function voiceStat(notes: ReportVoiceNote[]): ReportVoiceStat | null {
  if (notes.length === 0) return null;
  return { count: notes.length, seconds: Math.max(1, Math.round(notes.reduce((sum, note) => sum + note.durationMs, 0) / 1000)) };
}

/** Shared server-side aggregation for report groups and multi-observation exports. */
export function aggregateReportScores(values: ReadonlyArray<{ score: number; maxScore: number; percentage?: number | null } | null>) {
  const score = round2(values.reduce((sum, value) => sum + (value?.score ?? 0), 0));
  const maxScore = round2(values.reduce((sum, value) => sum + (value?.maxScore ?? 0), 0));
  const present = values.filter((value) => value !== null);
  const percentage = present.length === 1 && present[0]!.percentage !== undefined ? present[0]!.percentage : percentOf(score, maxScore);
  return { score, maxScore, percentage };
}

export function rangeColor(percentage: number | null, settings: SessionReportInput['settings']): HighlightStyle | null {
  if (percentage === null) return null;
  const band = performanceBand(percentage, { high: settings.highPerformanceThreshold, low: settings.lowThreshold });
  return highlightStyle(settings.resultColors[band]);
}

/** The level the answer stands on: of the criterion's own scale, or of the sheet's scale. */
function levelOf(checklist: Checklist, { item, result }: Row) {
  if (item.scale) return item.scale.levels.find((candidate) => candidate.value === result?.scaleLevel);
  return checklist.scoringMode === 'scale' ? checklist.scaleLevels?.find((candidate) => candidate.level === result?.scaleLevel) : undefined;
}

function criterionColor({ item, state, earned, max }: Row, level: ReturnType<typeof levelOf>) {
  if (state !== 'answered') return null;
  if (level && 'color' in level && level.color) return level.color;
  if (level && 'score' in level) {
    const scaleMax = item.scale ? Math.max(0, ...item.scale.levels.map((candidate) => candidate.score)) : 0;
    return defaultLevelColor(level.score, scaleMax);
  }
  if (max > 0 && earned >= max) return DEFAULT_LEVEL_COLORS.full;
  return earned <= 0 ? DEFAULT_LEVEL_COLORS.zero : DEFAULT_LEVEL_COLORS.partial;
}

function criterionVoice(voiceNotes: ReportVoiceNote[], itemId: string) {
  const own = voiceNotes.filter((note) => note.itemId === itemId);
  const answer = voiceStat(own.filter((note) => note.place === 'answer'));
  const reviewer = voiceStat(own.filter((note) => note.place === 'reviewer_comment'));
  return answer || reviewer ? { answer, reviewer } : null;
}

/** The texts of a criterion that are only there when written: its description and that of the chosen level. */
function descriptions(item: Row['item'], level: ReturnType<typeof levelOf>) {
  return {
    ...(item.descriptionEnabled && item.description ? { description: item.description } : {}),
    ...(level && 'description' in level && typeof level.description === 'string' && level.description ? { levelDescription: level.description } : {}),
  };
}

function criterionOf(input: SessionReportInput, row: Row, place: { groupId: string | null; number: string }) {
  const { item, result, state, earned, max } = row;
  const { checklist } = input.breakdown;
  // PR 416: a sheet without points reports answers only -- no score, maximum, percentage or verdict anywhere.
  const noScore = state === 'skipped' || checklist.scoringMode === 'none';
  const level = levelOf(checklist, row);
  const color = criterionColor(row, level);
  return {
    id: item.id,
    number: place.number,
    groupId: place.groupId,
    text: item.text,
    ...descriptions(item, level),
    state,
    score: noScore ? null : round2(earned),
    maxScore: noScore ? null : round2(max),
    levelLabel: level ? level.label : numberLabel(item, result?.numberValue),
    comment: result?.comment ?? null,
    voice: criterionVoice(input.voiceNotes ?? [], item.id),
    photo: result?.photoObjectKey ? { fileName: result.photoFileName ?? null } : null,
    reviewStatus: result?.reviewStatus ?? null,
    color: color ? highlightStyle(color) : null,
  };
}

export function buildCriteriaAndGroups(input: SessionReportInput) {
  const { breakdown, settings } = input;
  // Group numbers follow the sheet order and skip groups without criteria; ungrouped criteria are numbered on their own.
  const groupById = new Map(breakdown.checklist.itemGroups.map((group) => [group.id, group]));
  const { groupNumbers, itemNumbers } = checklistNumbers(breakdown.rows.map(({ item }) => item), breakdown.checklist.itemGroups);
  const numbered = breakdown.checklist.showNumbering !== false;
  const groupTotals = new Map<string | null, GroupTotals>();

  const criteria = breakdown.rows.map((row) => {
    const groupId = row.item.groupId && groupById.has(row.item.groupId) ? row.item.groupId : null;
    const totals = groupTotals.get(groupId) ?? { earned: 0, max: 0, count: 0 };
    groupTotals.set(groupId, { earned: totals.earned + row.earned, max: totals.max + row.max, count: totals.count + 1 });
    return criterionOf(input, row, { groupId, number: numbered ? itemNumbers.get(row.item.id)! : '' });
  });

  const groups = [...groupTotals.entries()]
    .filter(([groupId]) => groupId !== null)
    .map(([groupId, totals]) => {
      const percentage = breakdown.checklist.scoringMode === 'none' ? null : percentOf(totals.earned, totals.max);
      return {
        id: groupId, number: numbered ? groupNumbers.get(groupId as string)! : '', title: groupById.get(groupId as string)!.title,
        score: round2(totals.earned), maxScore: round2(totals.max), percentage, criteriaCount: totals.count,
        color: rangeColor(percentage, settings),
      };
    });

  return { criteria, groups };
}
