import { plainText } from '@lms/shared/rich-text';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { isNoteRequired } from './checklist-item-note.js';
import { isNumberItem } from './checklist-number-answer.js';
import { ChecklistScoreFormula, ScaleLevel, SubmitChecklistItemResultInput } from './checklists.schemas.js';
import { type ItemScaleRef, type ScoringItem, type CompletionItem, type CompletionResult } from './checklist-selects.js';
import type { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import type { ChecklistRuntime } from './checklist-runtime-types.js';

type ScoredItem = ItemScaleRef & { points: number; weight?: number | null };
type ScoredResult = CompletionResult & { points?: number | null };

/** Rows follow the sheet: groups by their order, criteria by their order inside a group, criteria without a group last. */
function inSheetOrder<Item extends { groupId?: string | null; order: number }>(items: Item[], orderedGroups: { id: string }[]) {
  const groupRank = new Map(orderedGroups.map((group, index) => [group.id, index]));
  const rank = (item: Item) => (item.groupId ? groupRank.get(item.groupId) ?? orderedGroups.length : orderedGroups.length);
  return [...items].sort((a, b) => rank(a) - rank(b) || a.order - b.order);
}

/** Points, percentage and whether every criterion is answered. */
export class ChecklistScoring {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runtime: ChecklistRuntimeReader,
  ) {}

  private itemScaleLevels(item: ItemScaleRef, scoringMode: string, scaleLevels: ScaleLevel[] | null): ScaleLevel[] | null {
    if (isNumberItem(item)) return null;
    if (item.scale) return item.scale.levels.map((level) => ({ level: level.value, label: level.label, points: level.score }));
    return scoringMode === 'scale' ? scaleLevels ?? [] : null;
  }

  computeItemPoints(
    scoringMode: string,
    item: ItemScaleRef & { points: number },
    scaleLevels: ScaleLevel[] | null,
    input: SubmitChecklistItemResultInput,
  ) {
    const levels = this.itemScaleLevels(item, scoringMode, scaleLevels);
    if (levels !== null) {
      const level = levels.find((candidate) => candidate.level === input.scaleLevel);

      if (!level) {
        throw new BadRequestException(item.scale ? 'Select a valid level from this criterion’s evaluation scale' : 'Invalid scale level for this checklist');
      }

      // PR 416: in a sheet without points a scale is only a set of answers; its points are not counted.
      return scoringMode === 'none' ? 0 : level.points;
    }

    if (scoringMode === 'none') {
      return 0;
    }

    if (scoringMode === 'all_required') {
      return input.checked ? 1 : 0;
    }

    // sum_points
    return input.checked ? item.points : 0;
  }

  // Assignment-time estimate only (used before any ChecklistItemResult exists, to seed the
  // instance's initial maxScore) -- assumes nothing skipped, since skip is a per-result state.
  // recomputeInstance() supersedes this with computeAggregateScore() as soon as any result exists.
  computeMaxScore(items: ScoringItem[], scoring: { scoringMode: string; scaleLevels: unknown }) {
    return items.reduce((sum, item) => sum + this.computeItemMax(scoring.scoringMode, item, scoring.scaleLevels as ScaleLevel[] | null) * (item.weight ?? 1), 0);
  }

  private computeItemMax(scoringMode: string, item: ItemScaleRef & { points: number }, scaleLevels: ScaleLevel[] | null) {
    if (scoringMode === 'none') return 0;
    const levels = this.itemScaleLevels(item, scoringMode, scaleLevels);
    if (levels !== null) {
      return levels.reduce((max, level) => Math.max(max, level.points), 0);
    }

    if (scoringMode === 'all_required') {
      return 1;
    }

    return item.points;
  }

  /** PR 510: criteria of this check that have a voice recording in their answer comment. */
  async itemsWithVoice(instanceId: string): Promise<Set<string>> {
    const rows = await this.prisma.checklistVoiceNote.findMany({ where: { instanceId, place: 'answer', itemId: { not: null } }, select: { itemId: true }, distinct: ['itemId'] });
    return new Set(rows.flatMap((row) => (row.itemId ? [row.itemId] : [])));
  }

  async itemHasVoice(instanceId: string, itemId: string): Promise<boolean> {
    return (await this.prisma.checklistVoiceNote.count({ where: { instanceId, itemId, place: 'answer' } })) > 0;
  }

  hasValidAnswer(scoringMode: string, result: CompletionResult | undefined, item?: ItemScaleRef) {
    if (!result || result.answerState === 'skipped') return false;
    if (isNumberItem(item)) return result.checked;
    if (item?.scale) return item.scale.levels.some((level) => level.value === result.scaleLevel);
    return scoringMode === 'scale' ? result.scaleLevel !== null : result.checked;
  }

  isItemSatisfied(scoringMode: string, item: CompletionItem, result: CompletionResult | undefined) {
    // A skipped item (explicit or auto-skipped) is a resolved item -- it never blocks
    // completion, regardless of isRequired: allowSkip is what an admin uses to say "this
    // criterion doesn't have to block the session," and skip is only reachable when it's true.
    if (result?.answerState === 'skipped') {
      return true;
    }

    // A measured number outside the limits is an answer too: it does not pass, but the criterion is not left empty.
    const hasAnswer = isNumberItem(item) ? typeof result?.numberValue === 'number' : this.hasValidAnswer(scoringMode, result, item);

    if (!hasAnswer) {
      return !item.isRequired;
    }

    if (isNoteRequired(item, result, Boolean(item.scale)) && !plainText(result?.comment ?? '').trim() && !result?.hasVoice) {
      return false;
    }

    return !item.photoRequired || Boolean(result?.photoObjectKey);
  }

  /**
   * ADR_CHECKLIST_SESSION_OVERLAY.md scoring v1: skipped items are excluded from BOTH the
   * numerator and denominator (a skip must not count as zero and must not inflate the max an
   * unanswerable item is scored against), each item's earned/max is multiplied by its
   * `weight` (default 1 -- a no-op for every pre-PR-290 checklist), and `scored=false` when the
   * resulting max is zero (e.g. every item got skipped) so the caller never reports a
   * misleading 0% for "nothing was actually scored."
   */
  computeAggregateScore(
    items: ScoringItem[],
    scoringMode: string,
    scaleLevels: ScaleLevel[] | null,
    resultByItemId: Map<string, CompletionResult>,
  ): { totalScore: number; maxScore: number; scored: boolean } {
    if (scoringMode === 'none') return { totalScore: 0, maxScore: 0, scored: false };

    let totalScore = 0;
    let maxScore = 0;

    for (const item of items) {
      const result = resultByItemId.get(item.id);
      if (result?.answerState === 'skipped') {
        continue;
      }

      const weight = item.weight ?? 1;
      maxScore += this.computeItemMax(scoringMode, item, scaleLevels) * weight;

      const earned = result && result.reviewStatus !== 'rejected'
        ? item.scale ? item.scale.levels.find((level) => level.value === result.scaleLevel)?.score ?? 0 : result.points ?? 0
        : 0;
      totalScore += earned * weight;
    }

    return { totalScore: Math.round(totalScore), maxScore: Math.round(maxScore), scored: maxScore > 0 };
  }

  /**
   * PR 300: pure score computation from persisted `ChecklistItemResult` rows + the immutable
   * template snapshot -- no writes, no status-transition side effects (unlike `recomputeInstance`,
   * which also derives/writes `ChecklistInstance.status` and persists auto-skip results). The
   * admin "recalculate" action must never mutate results or completion status, only the score.
   * Accepts an optional transaction client so `ChecklistSessionService.recalculateScore` can read
   * the results under the same Serializable isolation as its own write, closing the race with a
   * concurrent item-result submission.
   */
  async computeInstanceScore(instanceId: string, organizationId: string, client: Prisma.TransactionClient = this.prisma, formula: ChecklistScoreFormula = 'snapshot') {
    const instance = await client.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: { checklistId: true, templateSnapshot: true, snapshotVersion: true },
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');

    const checklist = await this.runtime.resolveRuntimeChecklist(instance, organizationId);
    const results = await client.checklistItemResult.findMany({
      where: { instanceId },
      select: { itemId: true, checked: true, scaleLevel: true, numberValue: true, points: true, photoObjectKey: true, reviewStatus: true, answerState: true, comment: true },
    });
    const itemIds = new Set(checklist.items.map((item) => item.id));
    const relevantResults = results.filter((result) => itemIds.has(result.itemId));
    const resultByItemId = new Map<string, CompletionResult>(relevantResults.map((result) => [result.itemId, result]));

    // Criteria mode counts valid marks equally: checkbox=true or a selected scale level.
    // Missing answers stay in the denominator; explicit skips do not. Rejected answers earn 0.
    const criteria = checklist.items.filter((item) => resultByItemId.get(item.id)?.answerState !== 'skipped');
    // PR 416: a sheet without points never has a score, whichever formula the session uses.
    const { totalScore, maxScore, scored } = checklist.scoringMode === 'none'
      ? { totalScore: 0, maxScore: 0, scored: false }
      : formula === 'criteria'
      ? { totalScore: criteria.filter((item) => {
          const result = resultByItemId.get(item.id);
          return result?.reviewStatus !== 'rejected' && this.hasValidAnswer(checklist.scoringMode, result, item);
        }).length, maxScore: criteria.length, scored: criteria.length > 0 }
      : this.computeAggregateScore(checklist.items, checklist.scoringMode, checklist.scaleLevels, resultByItemId);
    const percentage = scored ? Math.round((totalScore / maxScore) * 100) : 0;
    return { totalScore, maxScore, scored, percentage, passThreshold: checklist.passThreshold };
  }

  /** One criterion of the report: what it earned, what it could earn and whether it was answered. */
  private breakdownRow<Item extends ScoredItem, Result extends ScoredResult>(
    checklist: Pick<ChecklistRuntime, 'scoringMode' | 'scaleLevels'>,
    formula: ChecklistScoreFormula,
    item: Item,
    result: Result | null,
  ) {
    const skipped = result?.answerState === 'skipped';
    const answered = this.hasValidAnswer(checklist.scoringMode, result ?? undefined, item);
    const row = { item, result, state: skipped ? ('skipped' as const) : answered ? ('answered' as const) : ('unanswered' as const), earned: 0, max: 0 };
    // PR 416: without points the row carries neither earned nor max; `state` still tells answered from not.
    if (skipped || checklist.scoringMode === 'none') return row;
    const rejected = result?.reviewStatus === 'rejected';
    if (formula === 'criteria') return { ...row, max: 1, earned: !rejected && answered ? 1 : 0 };

    const weight = item.weight ?? 1;
    const points = result && !rejected
      ? item.scale ? item.scale.levels.find((level) => level.value === result.scaleLevel)?.score ?? 0 : result.points ?? 0
      : 0;
    return { ...row, max: this.computeItemMax(checklist.scoringMode, item, checklist.scaleLevels as ScaleLevel[] | null) * weight, earned: points * weight };
  }

  /**
   * PR 370: per-criterion view of the very same calculation `computeInstanceScore` runs, for the
   * detailed session report. Every number comes from the frozen snapshot plus the persisted
   * results through `computeItemMax` / `hasValidAnswer` (snapshot formula) or the equal-weight
   * marks rule (criteria formula, PR 362), so the report can never disagree with the score the
   * session list and analytics show. Rows follow the sheet order: groups by their order, criteria
   * by their order inside a group; criteria without a group come last.
   */
  async getScoreBreakdown(instanceId: string, organizationId: string, formula: ChecklistScoreFormula = 'snapshot') {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId },
      select: { checklistId: true, templateSnapshot: true, snapshotVersion: true },
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');

    const checklist = await this.runtime.resolveRuntimeChecklist(instance, organizationId);
    const results = await this.prisma.checklistItemResult.findMany({
      where: { instanceId },
      select: {
        itemId: true, checked: true, scaleLevel: true, numberValue: true, points: true, comment: true, photoObjectKey: true,
        photoFileName: true, reviewStatus: true, answerState: true,
      },
    });
    const resultByItemId = new Map(results.map((result) => [result.itemId, result]));
    const groups = [...(checklist.itemGroups ?? [])].sort((a, b) => a.order - b.order);
    const rows = inSheetOrder(checklist.items, groups).map((item) => this.breakdownRow(checklist, formula, item, resultByItemId.get(item.id) ?? null));

    const totalScore = rows.reduce((sum, row) => sum + row.earned, 0);
    const maxScore = rows.reduce((sum, row) => sum + row.max, 0);
    return {
      checklist: {
        title: checklist.title,
        ...(checklist.description ? { description: checklist.description } : {}),
        scoringMode: checklist.scoringMode,
        passThreshold: checklist.passThreshold,
        scaleLevels: checklist.scaleLevels as ScaleLevel[] | null,
        feedbackEnabled: checklist.feedbackEnabled ?? true,
        ...(checklist.showNumbering === false ? { showNumbering: false } : {}),
        ...(checklist.showPointsToLearner === true ? { showPointsToLearner: true } : {}),
        itemGroups: groups.map((group) => ({ id: group.id, title: group.title, order: group.order })),
      },
      rows,
      totals: { totalScore: Math.round(totalScore), maxScore: Math.round(maxScore), scored: maxScore > 0 },
    };
  }
}
