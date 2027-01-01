import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { nextInstanceStatus, type StatusChange } from './checklist-completion-rules.js';
import { expireDueChecklistInstances } from './checklist-deadlines.js';
import type { ChecklistInstanceReader } from './checklist-instance-reader.js';
import type { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import type { ChecklistRuntime, ChecklistSnapshotItem } from './checklist-runtime-types.js';
import type { ChecklistScoring } from './checklist-scoring.js';
import { instanceWithSnapshotSelect, type CompletionResult } from './checklist-selects.js';
import { freezeReportSettings, loadEffectiveSettings } from './checklist-settings-overrides.js';

export type RecomputeOptions = { skipAllUnanswered?: boolean; finish?: boolean };
type Results = Map<string, CompletionResult>;
type Check = { instanceId: string; organizationId: string };

const recomputeSelect = {
  checklistId: true,
  session: { select: { id: true } },
  status: true,
  dueAt: true,
  templateSnapshot: true,
  snapshotVersion: true,
  reportSettings: true,
} as const;

type RecomputedInstance = Prisma.ChecklistInstanceGetPayload<{ select: typeof recomputeSelect }>;

const isRecordNotFound = (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'P2025');

/** Recounting a check after anything that can change its result or state. */
export class ChecklistRecompute {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runtime: ChecklistRuntimeReader,
    private readonly scoring: ChecklistScoring,
    private readonly instances: ChecklistInstanceReader,
  ) {}

  async recomputeInstance(instanceId: string, organizationId: string, options: RecomputeOptions = {}) {
    const instance = await this.prisma.checklistInstance.findFirstOrThrow({ where: { id: instanceId, organizationId }, select: recomputeSelect });
    if (instance.status === 'expired') return this.instances.getInstance(instanceId, organizationId);

    const now = new Date();
    if (this.instances.shouldExpire(instance.status, instance.dueAt, now)) {
      await expireDueChecklistInstances(this.prisma, { id: instanceId, organizationId }, now);
      return this.instances.getInstance(instanceId, organizationId);
    }

    const checklist = await this.runtime.resolveRuntimeChecklist(instance, organizationId);
    const check = { instanceId, organizationId };
    const results = await this.loadResults(instanceId, checklist);
    await this.autoSkip(check, checklist, results, options);
    const change = this.statusOf(instance, checklist, results, options, now);
    return this.save(check, instance.reportSettings == null ? instance.checklistId : null, change, this.score(checklist, results, change.status));
  }

  private async loadResults(instanceId: string, checklist: ChecklistRuntime): Promise<Results> {
    const results = await this.prisma.checklistItemResult.findMany({
      where: { instanceId },
      select: { itemId: true, checked: true, scaleLevel: true, points: true, photoObjectKey: true, reviewStatus: true, answerState: true, comment: true },
    });
    const itemIds = new Set(checklist.items.map((item) => item.id));
    const voiceItems = await this.scoring.itemsWithVoice(instanceId);
    return new Map(results.filter((result) => itemIds.has(result.itemId)).map((result) => [result.itemId, { ...result, hasVoice: voiceItems.has(result.itemId) }]));
  }

  /**
   * An item with autoSkipUnanswered=true that has no valid answer on file resolves itself as skipped -- persisted as
   * a real ChecklistItemResult row (not just a computed value) so it shows up in the audit trail the same way an
   * explicit skip does.
   */
  private async autoSkip({ instanceId, organizationId }: Check, checklist: ChecklistRuntime, results: Results, options: RecomputeOptions) {
    const skipAll = options.skipAllUnanswered === true && checklist.allowFinishIncomplete === true;
    const candidates = checklist.items.filter((item) => this.isSkippable(checklist, item, results.get(item.id), skipAll));
    if (candidates.length === 0) return;
    await this.prisma.$transaction(
      candidates.map((item) =>
        this.prisma.checklistItemResult.upsert({
          where: { instanceId_itemId: { instanceId, itemId: item.id } },
          create: { organizationId, instanceId, itemId: item.id, answerState: 'skipped', points: 0 },
          update: { checked: false, scaleLevel: null, points: 0, answerState: 'skipped', reviewStatus: 'pending', reviewedBy: null, reviewedAt: null },
        }),
      ),
    );
    for (const item of candidates) {
      results.set(item.id, { itemId: item.id, checked: false, scaleLevel: null, photoObjectKey: null, reviewStatus: 'pending', answerState: 'skipped' });
    }
  }

  private isSkippable(checklist: ChecklistRuntime, item: ChecklistSnapshotItem, result: CompletionResult | undefined, skipAll: boolean) {
    if (!item.autoSkipUnanswered && !skipAll) return false;
    if (result?.answerState === 'skipped') return false;
    return !this.scoring.hasValidAnswer(checklist.scoringMode, result, item);
  }

  private statusOf(instance: RecomputedInstance, checklist: ChecklistRuntime, results: Results, options: RecomputeOptions, now: Date): StatusChange {
    const allRequirementsSatisfied =
      checklist.items.length > 0 &&
      checklist.items.every((item) => this.scoring.isItemSatisfied(checklist.scoringMode, item, results.get(item.id)));
    const itemById = new Map(checklist.items.map((item) => [item.id, item]));
    const reviewable = [...results.values()].filter((result) => this.scoring.hasValidAnswer(checklist.scoringMode, result, itemById.get(result.itemId)));
    const open = instance.status === 'assigned' || instance.status === 'in_progress';
    return nextInstanceStatus({
      status: instance.status,
      holdForFinish: instance.session == null && options.finish !== true && open,
      allRequirementsSatisfied,
      requiresReview: checklist.requiresReview,
      answeredCount: results.size,
      reviewableCount: reviewable.length,
      allReviewed: reviewable.every((result) => result.reviewStatus !== 'pending'),
    }, now);
  }

  private score(checklist: ChecklistRuntime, results: Results, status: string) {
    const { totalScore, maxScore, scored } = this.scoring.computeAggregateScore(checklist.items, checklist.scoringMode, checklist.scaleLevels, results);
    const percentage = scored ? Math.round((totalScore / maxScore) * 100) : 0;
    return { totalScore, maxScore, percentage, passed: scored && status === 'completed' && percentage >= checklist.passThreshold, scored };
  }

  /** `unfrozenSheet` is the sheet whose report settings are still to be frozen. */
  private async save({ instanceId, organizationId }: Check, unfrozenSheet: string | null, change: StatusChange, score: ReturnType<ChecklistRecompute['score']>) {
    const { status, submittedAt, completedAt } = change;
    // PR 397: the thresholds and colours the report paints from are frozen at the first completion, so a later
    // edit of the organization or sheet settings never repaints a finished report.
    const reportSettings = completedAt && unfrozenSheet
      ? freezeReportSettings(await loadEffectiveSettings(this.prisma, organizationId, unfrozenSheet))
      : undefined;

    try {
      const updated = await this.prisma.checklistInstance.update({
        where: { id: instanceId, organizationId, status: { not: 'expired' } },
        data: {
          status,
          ...(reportSettings ? { reportSettings: reportSettings as unknown as Prisma.InputJsonValue } : {}),
          ...score,
          ...(submittedAt ? { submittedAt } : {}),
          ...(completedAt ? { completedAt } : {}),
        },
        select: instanceWithSnapshotSelect,
      });
      return this.runtime.presentInstance(updated);
    } catch (error) {
      if (isRecordNotFound(error)) return this.instances.getInstance(instanceId, organizationId);
      throw error;
    }
  }
}
