import { analyticsFieldFilter } from '../user-fields/public.js';
import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import type { FolderActor } from './checklist-folder-tree.js';
import { analyticsEmployeeFilter, type ChecklistSheetAnalytics } from './checklist-sheet-analytics.js';
import { collectFeedbackFields, readFeedbackAnswers, type FeedbackAnswerSetSnapshot, type FeedbackLayout } from './checklist-feedback-layout.js';
import type { ChecklistItemAnalyticsQuery } from './checklists.schemas.js';

/**
 * PR 460: one sheet cut by criteria, groups, feedback fields and notes. Read-only. Everything comes from the
 * snapshot frozen with each instance, so editing the sheet later never rewrites history and a criterion removed
 * from the sheet still shows up (by its frozen text).
 */

type Level = { value: number; label: string; score: number; color?: string };
type SheetLevel = { level: number; label: string; points?: number; color?: string };
type SnapItem = { id: string; text?: string; points?: number; groupId?: string | null; scale?: { id: string; name: string; levels: Level[] } | null };
type SnapGroup = { id: string; title?: string; order?: number };
type Snapshot = {
  checklist?: {
    scoringMode?: string; scaleLevels?: SheetLevel[] | null; items?: SnapItem[]; itemGroups?: SnapGroup[];
    feedbackEnabled?: boolean; feedbackRequired?: boolean; feedbackLayout?: unknown; feedbackAnswerSets?: Record<string, FeedbackAnswerSetSnapshot>;
  };
} | null;

export type ItemAnalyticsRow = {
  sessionId: string | null;
  finishedAt: Date | null;
  snapshot: Snapshot;
  feedbackAnswers: Record<string, string | string[]>;
  employee: string;
  observer: string | null;
  results: ReadonlyArray<{ itemId: string; answerState: string; scaleLevel: number | null; checked: boolean; points: number; comment: string | null; reviewComment: string | null }>;
  /** PR 512: recordings of the criteria's comments (answer and reviewer), only their length. */
  voice?: ReadonlyArray<{ itemId: string | null; durationMs: number }>;
};

type LevelCount = { value: number; label: string | null; labelKey: 'yes' | 'no' | null; color: string | null; count: number };
type Metrics = { total: number; answered: number; skipped: number; scoreSum: number; scoreMax: number; scored: number; withNote: number; levels: Map<string, { kind: 'yes_no' | 'sheet' | 'scale'; name: string | null; levels: LevelCount[] }> };
const emptyMetrics = (): Metrics => ({ total: 0, answered: 0, skipped: 0, scoreSum: 0, scoreMax: 0, scored: 0, withNote: 0, levels: new Map() });

function bump(metrics: Metrics, key: string, base: { kind: 'yes_no' | 'sheet' | 'scale'; name: string | null }, level: Omit<LevelCount, 'count'>) {
  const block = metrics.levels.get(key) ?? { ...base, levels: [] };
  let entry = block.levels.find((candidate) => candidate.value === level.value && candidate.label === level.label);
  if (!entry) { entry = { ...level, count: 0 }; block.levels.push(entry); }
  entry.count += 1;
  metrics.levels.set(key, block);
}

const hasText = (value: string | null | undefined) => typeof value === 'string' && value.trim().length > 0;

/** How the sheet an instance was frozen from scores an answer. */
type Scoring = { sheetId: string; mode: string | undefined; sheetLevels: SheetLevel[] };
type Result = ItemAnalyticsRow['results'][number];

function addScore(metrics: Metrics, score: number, max: number) {
  metrics.scored += 1;
  metrics.scoreSum += score;
  metrics.scoreMax += max;
}

function addScaleAnswer(metrics: Metrics, scoring: Scoring, scale: NonNullable<SnapItem['scale']>, result: Result) {
  const level = scale.levels.find((candidate) => candidate.value === result.scaleLevel);
  if (!level) return;
  bump(metrics, `scale:${scale.id}`, { kind: 'scale', name: scale.name }, { value: level.value, label: level.label, labelKey: null, color: level.color ?? null });
  const max = Math.max(0, ...scale.levels.map((candidate) => candidate.score));
  if (scoring.mode !== 'none' && max > 0) addScore(metrics, level.score, max);
}

function addSheetAnswer(metrics: Metrics, scoring: Scoring, result: Result) {
  const level = scoring.sheetLevels.find((candidate) => candidate.level === result.scaleLevel);
  if (!level) return;
  bump(metrics, `sheet:${scoring.sheetId}`, { kind: 'sheet', name: null }, { value: level.level, label: level.label, labelKey: null, color: level.color ?? null });
  const max = Math.max(0, ...scoring.sheetLevels.map((candidate) => candidate.points ?? 0));
  if (max > 0) addScore(metrics, level.points ?? 0, max);
}

function addYesNoAnswer(metrics: Metrics, scoring: Scoring, item: SnapItem, result: Result) {
  bump(metrics, 'yes_no', { kind: 'yes_no', name: null }, { value: result.checked ? 1 : 0, label: null, labelKey: result.checked ? 'yes' : 'no', color: null });
  const points = item.points ?? 0;
  if (scoring.mode !== 'none' && points > 0) addScore(metrics, result.points, points);
}

/** Adds one criterion's answer from one instance to the metrics. */
function addAnswer(metrics: Metrics, scoring: Scoring, item: SnapItem, result: Result | undefined) {
  metrics.total += 1;
  if (!result) return;
  if (result.answerState === 'skipped') { metrics.skipped += 1; return; }
  if (result.answerState !== 'answered') return;
  metrics.answered += 1;
  if (hasText(result.comment) || hasText(result.reviewComment)) metrics.withNote += 1;
  if (item.scale) addScaleAnswer(metrics, scoring, item.scale, result);
  else if (scoring.mode === 'scale') addSheetAnswer(metrics, scoring, result);
  else addYesNoAnswer(metrics, scoring, item, result);
}

function present(metrics: Metrics) {
  return {
    total: metrics.total,
    answered: metrics.answered,
    skipped: metrics.skipped,
    remaining: Math.max(0, metrics.total - metrics.answered - metrics.skipped),
    completionPercentage: metrics.total > 0 ? Math.round((metrics.answered / metrics.total) * 100) : null,
    averagePercentage: metrics.scoreMax > 0 ? Math.round((metrics.scoreSum / metrics.scoreMax) * 100) : null,
    // PR 462: the raw sums, so the screen can recompute the total over a hand-picked set of criteria exactly.
    scoreSum: metrics.scoreSum,
    scoreMax: metrics.scoreMax,
    withNote: metrics.withNote,
    noteShare: metrics.answered > 0 ? Math.round((metrics.withNote / metrics.answered) * 100) : null,
    scales: [...metrics.levels.entries()].map(([scaleKey, block]) => ({ scaleKey, ...block, levels: [...block.levels].sort((a, b) => a.value - b.value) })),
  };
}

/** Criteria and groups: one pass over the instances, grouped by the frozen item id / group id. */
function buildCriteriaAndGroups(rows: readonly ItemAnalyticsRow[], sheetId: string) {
  const criteria = new Map<string, { id: string; text: string; groupId: string | null; order: number; metrics: Metrics }>();
  const groups = new Map<string | null, { id: string | null; title: string | null; order: number; criteriaIds: Set<string>; metrics: Metrics }>();
  for (const row of rows) {
    const checklist = row.snapshot?.checklist;
    const items = checklist?.items ?? [];
    const groupTitles = new Map((checklist?.itemGroups ?? []).map((group) => [group.id, group]));
    const resultById = new Map(row.results.map((result) => [result.itemId, result]));
    items.forEach((item, index) => {
      const groupId = item.groupId && groupTitles.has(item.groupId) ? item.groupId : null;
      const result = resultById.get(item.id);
      const entry = criteria.get(item.id) ?? { id: item.id, text: item.text ?? '', groupId, order: index, metrics: emptyMetrics() };
      // The newest frozen text wins (rows come newest first), a criterion removed from the sheet keeps its last text.
      if (!criteria.has(item.id)) criteria.set(item.id, entry);
      const scoring = { sheetId, mode: checklist?.scoringMode, sheetLevels: checklist?.scaleLevels ?? [] };
      addAnswer(entry.metrics, scoring, item, result);
      const group = groups.get(groupId) ?? { id: groupId, title: groupId ? groupTitles.get(groupId)?.title ?? null : null, order: groupId ? groupTitles.get(groupId)?.order ?? index : Number.MAX_SAFE_INTEGER, criteriaIds: new Set<string>(), metrics: emptyMetrics() };
      group.criteriaIds.add(item.id);
      groups.set(groupId, group);
      addAnswer(group.metrics, scoring, item, result);
    });
  }
  return {
    criteria: [...criteria.values()].sort((a, b) => a.order - b.order).map((entry) => ({ id: entry.id, text: entry.text, groupId: entry.groupId, ...present(entry.metrics) })),
    groups: [...groups.values()].sort((a, b) => a.order - b.order).map((entry) => ({ id: entry.id, title: entry.title, criteriaCount: entry.criteriaIds.size, ...present(entry.metrics) })),
  };
}

type FeedbackFieldCount = { id: string; kind: 'text' | 'choice'; title: string; builtin: string | null; sessions: number; filled: number; options: Map<string, { id: string; name: string; count: number }> };
type Checklist = NonNullable<NonNullable<Snapshot>['checklist']>;

/** The fields the sheet asked for when the instance was frozen; the classic three when it had no layout of its own. */
function feedbackFieldsOf(checklist: Checklist) {
  const layout = (checklist.feedbackLayout ?? null) as FeedbackLayout | null;
  return layout ? collectFeedbackFields(layout) : collectFeedbackFields({ fields: ['strengths', 'developmentAreas', 'nextSteps'].map((id) => ({ id, kind: 'text' as const, title: '', required: false, builtin: id as 'strengths' | 'developmentAreas' | 'nextSteps' })), sections: [] });
}

function chosenValues(answer: string | string[] | undefined) {
  if (Array.isArray(answer)) return answer;
  return typeof answer === 'string' && answer.trim() ? [answer] : [];
}

function countOptions(entry: FeedbackFieldCount, values: string[], set: FeedbackAnswerSetSnapshot | undefined) {
  for (const optionId of values) {
    const option = set?.options.find((candidate) => candidate.id === optionId);
    const slot = entry.options.get(optionId) ?? { id: optionId, name: option?.name ?? optionId, count: 0 };
    slot.count += 1;
    entry.options.set(optionId, slot);
  }
}

function addFeedback(fields: Map<string, FeedbackFieldCount>, row: ItemAnalyticsRow, checklist: Checklist) {
  for (const field of feedbackFieldsOf(checklist)) {
    const entry = fields.get(field.id) ?? { id: field.id, kind: field.kind, title: field.title, builtin: field.builtin ?? null, sessions: 0, filled: 0, options: new Map() };
    entry.sessions += 1;
    const values = chosenValues(row.feedbackAnswers[field.id]);
    if (values.length > 0) entry.filled += 1;
    if (field.kind === 'choice' && field.answerSetId) countOptions(entry, values, checklist.feedbackAnswerSets?.[field.answerSetId]);
    fields.set(field.id, entry);
  }
}

/** Feedback: per field of the frozen layouts, how many sessions filled it and how the chosen options spread. */
function buildFeedback(rows: readonly ItemAnalyticsRow[]) {
  const fields = new Map<string, FeedbackFieldCount>();
  for (const row of rows) {
    const checklist = row.snapshot?.checklist;
    if (row.sessionId === null || !checklist || checklist.feedbackEnabled === false) continue;
    addFeedback(fields, row, checklist);
  }
  return [...fields.values()].map((entry) => ({
    id: entry.id, kind: entry.kind, title: entry.title, builtin: entry.builtin,
    sessions: entry.sessions, filled: entry.filled, notFilled: entry.sessions - entry.filled,
    options: entry.kind === 'choice' ? [...entry.options.values()].sort((a, b) => b.count - a.count) : [],
  }));
}

export const NOTES_PAGE_SIZE = 20;

/** Notes: the per-criterion counts come from the criteria cut, the list is every note, newest first, paged. */
function buildNotes(rows: readonly ItemAnalyticsRow[], sheetId: string, { page = 1, itemId, pageSize = NOTES_PAGE_SIZE }: NotesPage) {
  const { criteria } = buildCriteriaAndGroups(rows, sheetId);
  const list: Array<{ sessionId: string | null; itemId: string; itemText: string; comment: string | null; reviewComment: string | null; voiceSeconds: number | null; at: string | null; employee: string; observer: string | null }> = [];
  for (const row of rows) {
    const texts = new Map((row.snapshot?.checklist?.items ?? []).map((item) => [item.id, item.text ?? '']));
    for (const result of row.results) {
      if (itemId && result.itemId !== itemId) continue;
      const voiceMs = (row.voice ?? []).filter((note) => note.itemId === result.itemId).reduce((sum, note) => sum + note.durationMs, 0);
      if (!hasText(result.comment) && !hasText(result.reviewComment) && voiceMs === 0) continue;
      list.push({ sessionId: row.sessionId, itemId: result.itemId, itemText: texts.get(result.itemId) ?? '', comment: hasText(result.comment) ? result.comment : null, reviewComment: hasText(result.reviewComment) ? result.reviewComment : null, voiceSeconds: voiceMs > 0 ? Math.max(1, Math.round(voiceMs / 1000)) : null, at: row.finishedAt ? row.finishedAt.toISOString() : null, employee: row.employee, observer: row.observer });
    }
  }
  list.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  return {
    criteria: criteria.map((entry) => ({ id: entry.id, text: entry.text, answered: entry.answered, withNote: entry.withNote, noteShare: entry.noteShare })),
    notes: { total: list.length, page, pageSize, items: list.slice((page - 1) * pageSize, page * pageSize) },
  };
}

/** Which notes the caller wants: a page of them, optionally of one criterion. */
export type NotesPage = { page?: number; itemId?: string; pageSize?: number };

/** Pure: the requested cut of the prepared rows (rows arrive newest first). */
export function buildItemAnalytics(by: ChecklistItemAnalyticsQuery['by'], rows: readonly ItemAnalyticsRow[], sheetId: string, notes: NotesPage = {}) {
  const base = { by, instances: rows.length };
  if (by === 'criteria') return { ...base, criteria: buildCriteriaAndGroups(rows, sheetId).criteria };
  if (by === 'groups') return { ...base, groups: buildCriteriaAndGroups(rows, sheetId).groups };
  if (by === 'feedback') return { ...base, feedback: buildFeedback(rows) };
  return { ...base, ...buildNotes(rows, sheetId, notes) };
}

const MAX_ROWS = 5000;
const personName = (person: { firstName: string; lastName: string } | null | undefined) => (person ? `${person.lastName} ${person.firstName}`.trim() : null);

/** Plain helper (built in ChecklistsService's constructor body, not injected). */
export class ChecklistItemAnalytics {
  constructor(private readonly prisma: PrismaService, private readonly access: ChecklistSheetAnalytics) {}

  /** `allNotes` (PR 463, the export) returns the whole notes list in one page instead of 20. */
  async items(organizationId: string, actor: FolderActor, userScope: Prisma.UserWhereInput, sheetCut: { checklistId: string; allNotes?: boolean }, query: ChecklistItemAnalyticsQuery) {
    const { checklistId } = sheetCut;
    const accessible = await this.access.accessible(organizationId, actor);
    // A sheet the viewer may not open is indistinguishable from one that does not exist.
    if (!accessible.some((sheet) => sheet.id === checklistId)) throw new NotFoundException('Checklist not found');
    const from = new Date(query.from);
    const to = new Date(query.to);
    const fieldScope = await analyticsFieldFilter(this.prisma, organizationId, actor.roles, query.fieldFilters);
    const employeeFilter = analyticsEmployeeFilter(
      organizationId, query.fieldFilters ? { AND: [userScope, fieldScope] } : userScope, query,
    );
    const person = { select: { firstName: true, lastName: true } } as const;
    const instanceSelect = {
      completedAt: true, templateSnapshot: true, user: person,
      voiceNotes: { where: { place: { not: 'summary' } }, select: { itemId: true, durationMs: true } },
      results: { select: { itemId: true, answerState: true, scaleLevel: true, checked: true, points: true, comment: true, reviewComment: true } },
    } as const;
    const [sessions, selfDone] = await Promise.all([
      this.prisma.checklistSession.findMany({
        where: { organizationId, deletedAt: null, status: { not: 'cancelled' }, scheduledAt: { gte: from, lte: to }, ...(query.observerId ? { observerId: query.observerId } : {}), instance: { deletedAt: null, checklistId, user: employeeFilter } },
        select: { id: true, feedbackAnswers: true, strengths: true, developmentAreas: true, nextSteps: true, scheduledAt: true, observer: person, instance: { select: instanceSelect } },
        orderBy: { scheduledAt: 'desc' }, take: MAX_ROWS,
      }),
      query.observerId ? Promise.resolve([]) : this.prisma.checklistInstance.findMany({
        where: { organizationId, deletedAt: null, session: { is: null }, status: 'completed', completedAt: { gte: from, lte: to }, checklistId, user: employeeFilter },
        select: instanceSelect, orderBy: { completedAt: 'desc' }, take: MAX_ROWS,
      }),
    ]);
    const rows: ItemAnalyticsRow[] = [
      ...sessions.map((session) => ({
        sessionId: session.id, finishedAt: session.instance.completedAt ?? session.scheduledAt, snapshot: (session.instance.templateSnapshot ?? null) as Snapshot,
        feedbackAnswers: readFeedbackAnswers(session), employee: personName(session.instance.user) ?? '', observer: personName(session.observer), results: session.instance.results, voice: session.instance.voiceNotes,
      })),
      ...selfDone.map((instance) => ({
        sessionId: null, finishedAt: instance.completedAt, snapshot: (instance.templateSnapshot ?? null) as Snapshot,
        feedbackAnswers: {}, employee: personName(instance.user) ?? '', observer: null, results: instance.results, voice: instance.voiceNotes,
      })),
    ];
    // Newest first, so the latest frozen text of a criterion wins.
    rows.sort((a, b) => (b.finishedAt?.getTime() ?? 0) - (a.finishedAt?.getTime() ?? 0));
    const notes = { page: sheetCut.allNotes ? 1 : query.page, itemId: query.itemId, pageSize: sheetCut.allNotes ? 1_000_000 : NOTES_PAGE_SIZE };
    return { ...buildItemAnalytics(query.by, rows, checklistId, notes), period: { from: query.from, to: query.to }, truncated: sessions.length >= MAX_ROWS || selfDone.length >= MAX_ROWS };
  }
}
