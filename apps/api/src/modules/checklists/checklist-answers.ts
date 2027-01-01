import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { UploadService } from '../upload/public.js';
import type { ChecklistInstanceReader } from './checklist-instance-reader.js';
import { isNoteRequired } from './checklist-item-note.js';
import { withNumberAnswer } from './checklist-number-answer.js';
import type { ChecklistRecompute } from './checklist-recompute.js';
import type { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import type { ChecklistSnapshotItem } from './checklist-runtime-types.js';
import type { ChecklistScoring } from './checklist-scoring.js';
import { clearSignature, saveSignature } from './checklist-signature.js';
import type { ChecklistWriteGuard } from './checklist-write-guard.js';
import type { ReviewChecklistItemResultInput, SkipChecklistItemInput, SubmitChecklistItemResultInput } from './checklists.schemas.js';

/** Which criterion of which check somebody answers, and who that is. */
type Answering = [instanceId: string, itemId: string, organizationId: string, requesterId: string, isPrivileged: boolean];
type Found = Awaited<ReturnType<ChecklistWriteGuard['findForAnswer']>>;

/** Answering criteria and reviewing the answers. */
export class ChecklistAnswers {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runtime: ChecklistRuntimeReader,
    private readonly recompute: ChecklistRecompute,
    private readonly guard: ChecklistWriteGuard,
    private readonly services: { scoring: ChecklistScoring; uploadService: UploadService; instances: ChecklistInstanceReader },
  ) {}

  async submitItemResult(...args: [...Answering, input: SubmitChecklistItemResultInput]) {
    const [instanceId, itemId, organizationId, requesterId, isPrivileged, rawInput] = args;
    const instance = await this.guard.findForAnswer(instanceId, organizationId);
    await this.guard.assertWritableInstance(instance, { organizationId, requesterId, isPrivileged });
    const { checklist, item } = await this.findItem(instance, organizationId, itemId);

    const input = withNumberAnswer(item, rawInput);
    const answers = input.checked !== undefined || input.scaleLevel !== undefined;
    await this.assertExplained(instanceId, item, input, answers);
    const points = answers ? this.services.scoring.computeItemPoints(checklist.scoringMode, item, checklist.scaleLevels, input) : 0;
    await this.saveAnswer({ organizationId, instanceId, itemId }, input, answers ? points : null);

    if (answers && instance.signedAt) await clearSignature(this.prisma, instanceId, organizationId);
    return this.recounted(instance, { organizationId, instanceId, actorUserId: requesterId, itemId, eventType: 'item_answered' });
  }

  private async findItem(instance: Found, organizationId: string, itemId: string) {
    const checklist = await this.runtime.resolveRuntimeChecklist(instance, organizationId);
    const item = checklist.items.find((candidate) => candidate.id === itemId);
    if (!item) throw new NotFoundException('Checklist item not found');
    return { checklist, item };
  }

  /**
   * PR 415: an explanation the criterion requires for this answer must come with it (or already be on file).
   * Criteria without a rule cost no extra read.
   */
  private async assertExplained(instanceId: string, item: ChecklistSnapshotItem, input: SubmitChecklistItemResultInput, answers: boolean) {
    if (item.noteRequired !== true || !item.noteRule || item.noteRule === 'off') return;
    const existing = await this.prisma.checklistItemResult.findUnique({
      where: { instanceId_itemId: { instanceId, itemId: item.id } },
      select: { checked: true, scaleLevel: true, answerState: true, comment: true },
    });
    const next = answers ? { checked: input.checked ?? false, scaleLevel: input.scaleLevel ?? null, answerState: 'answered' } : existing ?? undefined;
    const comment = input.comment !== undefined ? input.comment : existing?.comment ?? '';
    if (next && isNoteRequired(item, next, Boolean(item.scale)) && !comment.trim() && !(await this.services.scoring.itemHasVoice(instanceId, item.id))) {
      throw new BadRequestException(`An explanation is required for the criterion "${item.text}"`);
    }
  }

  /** `points` is null when only the comment or the photo link is saved: the chosen level and the review stay. */
  private async saveAnswer(key: { organizationId: string; instanceId: string; itemId: string }, input: SubmitChecklistItemResultInput, points: number | null) {
    const { instanceId, itemId } = key;
    const answers = points !== null;
    await this.prisma.checklistItemResult.upsert({
      where: { instanceId_itemId: { instanceId, itemId } },
      create: {
        ...key,
        checked: input.checked ?? false,
        scaleLevel: input.scaleLevel,
        numberValue: input.numberValue,
        points: points ?? 0,
        photoUrl: input.photoUrl,
        comment: input.comment,
        answerState: answers ? 'answered' : 'unanswered',
      },
      update: {
        photoUrl: input.photoUrl,
        comment: input.comment,
        // Metadata-only saves preserve the selected level, points and skip/review state.
        ...(answers ? {
          checked: input.checked ?? false,
          scaleLevel: input.scaleLevel,
          numberValue: input.numberValue ?? null,
          points,
          answerState: 'answered',
          reviewStatus: 'pending',
          reviewedBy: null,
          reviewedAt: null,
        } : {}),
      },
    });
  }

  private async recounted(previous: { status: string }, change: Parameters<ChecklistWriteGuard['recordMutationEvents']>[0]) {
    const updated = await this.recompute.recomputeInstance(change.instanceId, change.organizationId);
    await this.guard.recordMutationEvents(change, previous.status, updated.status);
    return updated;
  }

  /**
   * PR 425: takes an answer back ("not answered"). Photo and comment stay; points, the selected
   * level and any skip mark go. A finished (submitted/completed) instance cannot be changed (409).
   */
  async clearItemAnswer(...[instanceId, itemId, organizationId, requesterId, isPrivileged]: Answering) {
    const instance = await this.guard.findForAnswer(instanceId, organizationId);
    if (instance.status === 'submitted' || instance.status === 'completed') {
      throw new ConflictException('A finished checklist cannot be changed');
    }
    await this.guard.assertWritableInstance(instance, { organizationId, requesterId, isPrivileged });
    await this.findItem(instance, organizationId, itemId);

    await this.prisma.checklistItemResult.updateMany({
      where: { instanceId, itemId, organizationId },
      data: { checked: false, scaleLevel: null, numberValue: null, points: 0, answerState: 'unanswered', reviewStatus: 'pending', reviewedBy: null, reviewedAt: null },
    });
    if (instance.signedAt) await clearSignature(this.prisma, instanceId, organizationId);
    return this.recounted(instance, { organizationId, instanceId, actorUserId: requesterId, itemId, eventType: 'item_answered' });
  }

  async skipItem(...args: [...Answering, input: SkipChecklistItemInput]) {
    const [instanceId, itemId, organizationId, requesterId, isPrivileged, input] = args;
    const instance = await this.guard.findForAnswer(instanceId, organizationId);
    await this.guard.assertWritableInstance(instance, { organizationId, requesterId, isPrivileged });
    const { checklist, item } = await this.findItem(instance, organizationId, itemId);
    if (!(item.allowSkip ?? false) && checklist.allowSkipAll !== true) {
      throw new BadRequestException('This checklist item cannot be skipped');
    }

    await this.saveSkip({ organizationId, instanceId, itemId }, input.comment);
    if (instance.signedAt) await clearSignature(this.prisma, instanceId, organizationId);
    return this.recounted(instance, { organizationId, instanceId, actorUserId: requesterId, itemId, eventType: 'item_answered' });
  }

  /** A skipped criterion keeps no photo: the row lets go of it and the stored object is removed. */
  private async saveSkip(key: { organizationId: string; instanceId: string; itemId: string }, comment: string | undefined) {
    const where = { instanceId_itemId: { instanceId: key.instanceId, itemId: key.itemId } };
    const existing = await this.prisma.checklistItemResult.findUnique({ where, select: { photoObjectKey: true } });
    await this.prisma.checklistItemResult.upsert({
      where,
      create: { ...key, checked: false, scaleLevel: null, points: 0, comment, answerState: 'skipped' },
      update: {
        checked: false,
        scaleLevel: null,
        points: 0,
        photoUrl: null,
        photoObjectKey: null,
        photoFileName: null,
        photoMimeType: null,
        photoSizeBytes: null,
        comment,
        answerState: 'skipped',
        reviewStatus: 'pending',
        reviewedBy: null,
        reviewedAt: null,
      },
    });
    if (existing?.photoObjectKey) await this.services.uploadService.deleteObject(existing.photoObjectKey).catch(() => undefined);
  }

  async reviewItemResult(...args: [instanceId: string, itemId: string, organizationId: string, reviewerId: string, input: ReviewChecklistItemResultInput]) {
    const [instanceId, itemId, organizationId, reviewerId, input] = args;
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });

    if (!instance) {
      throw new NotFoundException('Checklist assignment not found');
    }

    if (instance.status !== 'submitted') {
      throw new BadRequestException('This checklist assignment is not awaiting review');
    }

    const result = await this.prisma.checklistItemResult.findUnique({
      where: { instanceId_itemId: { instanceId, itemId } },
      select: { id: true },
    });

    if (!result) {
      throw new NotFoundException('Checklist item result not found');
    }

    await this.prisma.checklistItemResult.update({
      where: { instanceId_itemId: { instanceId, itemId } },
      data: {
        reviewStatus: input.status,
        reviewComment: input.comment,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
      },
    });

    const eventType = input.status === 'approved' ? 'item_approved' : 'item_rejected';
    return this.recounted(instance, { organizationId, instanceId, actorUserId: reviewerId, itemId, eventType });
  }

  /** Plan 28.11 (9): the signature of the checked person, taken on the screen of whoever fills the sheet, before it is finished. */
  async signInstance(...args: [instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean, input: { signature: string; signerName: string }]) {
    const [instanceId, organizationId, requesterId, isPrivileged, input] = args;
    await this.guard.assertInstanceWritable(instanceId, organizationId, requesterId, isPrivileged);
    await saveSignature(this.prisma, instanceId, organizationId, input);
    return this.services.instances.getInstance(instanceId, organizationId);
  }
}
