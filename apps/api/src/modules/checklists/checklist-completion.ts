import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { pickAnswerSets } from './checklist-feedback-layout.js';
import type { ChecklistRecompute } from './checklist-recompute.js';
import { afterCheck } from './checklist-remediation.js';
import type { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import type { ChecklistRuntime, ChecklistSnapshotItem } from './checklist-runtime-types.js';
import type { ChecklistScoring } from './checklist-scoring.js';
import type { CompletionResult } from './checklist-selects.js';
import { assertSelfCheckPlaceAndPhoto } from './checklist-self-place.js';
import { assertSigned } from './checklist-signature.js';

/** Finishing a check, and bringing a not yet started one up to date. */
export class ChecklistCompletion {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runtime: ChecklistRuntimeReader,
    private readonly scoring: ChecklistScoring,
    private readonly recompute: ChecklistRecompute,
    private readonly services: { auditLog: AuditLogService; answerSetService: ChecklistAnswerSetService },
  ) {}

  async finishInstance(instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean) {
    const instance = await this.findFinishable(instanceId, organizationId, requesterId, isPrivileged);
    const checklist = await this.runtime.resolveRuntimeChecklist(instance, organizationId);
    await this.assertAllAnswered(instanceId, checklist);
    if (instance.userId === requesterId) await assertSelfCheckPlaceAndPhoto(this.prisma, organizationId, instanceId, instance.checklistId); // the executor is on the spot; someone closing another's sheet cannot give its place

    await assertSigned(this.prisma, instanceId, organizationId, checklist.signatureRequired);
    const updated = await this.recompute.recomputeInstance(instanceId, organizationId, { finish: true });
    await this.prisma.$transaction((tx) => afterCheck(tx, organizationId, instanceId, requesterId));
    await this.services.auditLog.record({
      organizationId,
      actorId: requesterId,
      action: 'checklist_instance.finished',
      targetType: 'checklist_instance',
      targetId: instanceId,
      summary: 'Finished the check',
      metadata: { status: updated.status },
    });
    return updated;
  }

  private async findFinishable(instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean) {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId },
      select: { id: true, status: true, userId: true, checklistId: true, templateSnapshot: true, snapshotVersion: true, session: { select: { id: true } } },
    });
    if (!instance) throw new NotFoundException('Checklist instance not found');
    if (instance.userId !== requesterId && !isPrivileged) throw new ForbiddenException('Only the executor can finish this check');
    if (instance.session) throw new BadRequestException('A session is finished by completing the session');
    if (instance.status !== 'assigned' && instance.status !== 'in_progress') throw new ConflictException('The check is already finished');
    return instance;
  }

  private async assertAllAnswered(instanceId: string, checklist: ChecklistRuntime) {
    const results = await this.prisma.checklistItemResult.findMany({
      where: { instanceId },
      select: { itemId: true, checked: true, scaleLevel: true, numberValue: true, points: true, photoObjectKey: true, reviewStatus: true, answerState: true, comment: true },
    });
    const voiceItems = await this.scoring.itemsWithVoice(instanceId);
    const byItem = new Map<string, CompletionResult>(results.map((result) => [result.itemId, { ...result, hasVoice: voiceItems.has(result.itemId) }]));
    const missing = checklist.items.filter((item) => !this.scoring.isItemSatisfied(checklist.scoringMode, item, byItem.get(item.id))).map((item) => item.id);
    if (missing.length > 0) throw new ConflictException({ message: 'Required criteria are not answered', missingItemIds: missing });
  }

  /**
   * PR 330: called when an observer completes a session on a checklist whose frozen snapshot has
   * `allowFinishIncomplete`. Every criterion still without an answer is recorded as skipped (the
   * same persisted `answerState='skipped'` row auto-skip writes, so scoring v1 leaves it out of
   * both numerator and denominator) and the instance is recomputed. A no-op when the snapshot
   * does not allow it, so a stricter checklist still needs every required criterion answered.
   */
  async finishIncompleteInstance(instanceId: string, organizationId: string) {
    return this.recompute.recomputeInstance(instanceId, organizationId, { skipAllUnanswered: true });
  }

  /**
   * PR 369: an evaluation scale may be edited while checklists using it are assigned. Instances
   * keep a frozen copy of the levels, so an instance whose session has not started yet is brought
   * up to date when the observer starts it. Once any answer exists the snapshot is left alone, so
   * started and finished work is never re-scored. A scale that no longer exists keeps its copy.
   */
  async refreshScaleSnapshot(instanceId: string, organizationId: string) {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId },
      select: { templateSnapshot: true, _count: { select: { results: true } } },
    });
    if (!instance || instance._count.results > 0 || instance.templateSnapshot == null) return;

    const snapshot = this.runtime.parseTemplateSnapshot(instance.templateSnapshot);
    if (!snapshot) return;
    const scales = await this.freshScales(organizationId, snapshot.checklist);
    const answers = await this.freshAnswerSets(organizationId, snapshot.checklist);
    if (!scales.changed && !answers.changed) return;

    const checklist = { ...snapshot.checklist, items: scales.items, feedbackAnswerSets: answers.feedbackAnswerSets };
    await this.prisma.checklistInstance.update({
      where: { id: instanceId },
      data: { templateSnapshot: { ...snapshot, checklist } as unknown as Prisma.InputJsonValue },
    });
  }

  private async freshScales(organizationId: string, checklist: ChecklistRuntime) {
    const scaled = checklist.items.filter((item) => item.scaleId);
    const fresh = scaled.length === 0 ? [] : await this.runtime.attachItemScales(this.prisma, organizationId, scaled as (ChecklistSnapshotItem & { scaleId: string })[]);
    const freshById = new Map(fresh.map((item) => [item.id, item.scale]));
    let changed = false;
    const items = checklist.items.map((item) => {
      const scale = freshById.get(item.id);
      if (!scale || JSON.stringify(scale) === JSON.stringify(item.scale)) return item;
      changed = true;
      return { ...item, scale };
    });
    return { items, changed };
  }

  /** PR 405: answer sets follow the same rule as scales -- an edit reaches sessions that have not started yet. */
  private async freshAnswerSets(organizationId: string, checklist: ChecklistRuntime) {
    const layout = checklist.feedbackLayout ?? null;
    const frozen = checklist.feedbackAnswerSets ?? {};
    const fresh = layout ? pickAnswerSets(layout, await this.services.answerSetService.loadForLayout(organizationId, layout)) : frozen;
    // A deleted set keeps its frozen copy.
    const feedbackAnswerSets = { ...frozen, ...fresh };
    return { feedbackAnswerSets, changed: JSON.stringify(feedbackAnswerSets) !== JSON.stringify(frozen) };
  }
}
