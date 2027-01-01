import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { sanitizeAppearance } from '@lms/shared/checklist-appearance';
import { PrismaService } from '../../database/prisma.service.js';
import { withResolvedLevelColors } from './checklist-colors.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { parseFeedbackLayout, pickAnswerSets } from './checklist-feedback-layout.js';
import { presentSignature } from './checklist-signature.js';
import { ITEM_ANSWER_SELECT } from './checklist-item-fields.js';
import { taskSettings } from './checklist-task-settings.js';
import type { ChecklistRuntime, ChecklistSnapshotItem, ChecklistSnapshotItemGroup, ChecklistSnapshotItemScale } from './checklist-runtime-types.js';
import { GUEST_USER_EMAIL } from './checklist-public-access.js';
import { ContextField, ScaleLevel } from './checklists.schemas.js';
import { isSnapshotChecklist } from './checklist-snapshot-guard.js';
import { CHECKLIST_SNAPSHOT_VERSION, checklistWithGroupsSelect, type ChecklistTemplateSnapshot, type SnapshotInstance, type SnapshotRuntimeRef } from './checklist-selects.js';

/** What an assigned check looks like: the sheet frozen when it was given out, or the live one for old rows. */
export class ChecklistRuntimeReader {
  constructor(
    private readonly answerSetService: ChecklistAnswerSetService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * PR 293: resolves each item's `scaleId` (if any) against the live ChecklistScale table and
   * embeds the result as `scale` -- this is the one and only place a live scale lookup happens;
   * everywhere else (scoring, review, display) reads the already-resolved `scale` back out of the
   * instance's templateSnapshot, never re-queries ChecklistScale. Called once per snapshot build
   * (at assignment, or when regenerating a legacy pre-snapshot instance's runtime view), so a
   * later edit or archival of the scale can never retroactively change an existing instance.
   */
  async attachItemScales<T extends { scaleId: string | null; answerKind?: string }>(
    db: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    items: T[],
  ): Promise<(T & { scale: ChecklistSnapshotItemScale | null })[]> {
    const scaleOf = (item: T) => (item.answerKind === 'number' ? null : item.scaleId); // a measured number is not answered by a scale
    const scaleIds = [...new Set(items.map(scaleOf).filter((id): id is string => id != null))];
    const scaleMap = new Map<string, ChecklistSnapshotItemScale>();
    if (scaleIds.length > 0) {
      const scales = await db.checklistScale.findMany({
        where: { id: { in: scaleIds }, organizationId },
        include: { levels: { orderBy: { value: 'asc' } } },
      });
      for (const scale of scales) {
        scaleMap.set(scale.id, {
          id: scale.id,
          name: scale.name,
          levels: withResolvedLevelColors(scale.levels).map((level) => ({ value: level.value, label: level.label, score: level.score, color: level.color })),
        });
      }
    }

    return items.map((item) => ({ ...item, scale: scaleMap.get(scaleOf(item) ?? '') ?? null }));
  }

  toRuntimeChecklist(
    checklist: {
      id: string;
      organizationId: string;
      title: string;
      description: string | null;
      status: string;
      scoringMode: string;
      passThreshold: number;
      scaleLevels: Prisma.JsonValue | null;
      requiresReview: boolean;
      contextFields?: Prisma.JsonValue | null;
      defaultLocationCapturePolicy?: string | null;
      preSessionVisibility?: string;
      allowFinishIncomplete?: boolean;
      forbidGalleryPhotos?: boolean;
      feedbackEnabled?: boolean;
      feedbackRequired?: boolean;
      feedbackLayout?: Prisma.JsonValue | null;
      appearance?: Prisma.JsonValue | null;
      allowSkipAll?: boolean;
      showNumbering?: boolean;
      showPointsToLearner?: boolean;
      signatureRequired?: boolean;
      taskOnFail?: boolean; taskDueDays?: number; taskAssigneeId?: string | null; remedialLongreadId?: string | null; remedialDueDays?: number; remedialRecheck?: boolean;
      itemGroups?: ChecklistSnapshotItemGroup[];
    },
    items: ChecklistSnapshotItem[],
  ): ChecklistRuntime {
    return {
      id: checklist.id,
      organizationId: checklist.organizationId,
      title: checklist.title,
      description: checklist.description,
      status: checklist.status,
      scoringMode: checklist.scoringMode,
      passThreshold: checklist.passThreshold,
      scaleLevels: checklist.scaleLevels as ScaleLevel[] | null,
      requiresReview: checklist.requiresReview,
      contextFields: checklist.contextFields as ContextField[] | null | undefined,
      defaultLocationCapturePolicy: checklist.defaultLocationCapturePolicy,
      preSessionVisibility: checklist.preSessionVisibility,
      allowFinishIncomplete: checklist.allowFinishIncomplete,
      forbidGalleryPhotos: checklist.forbidGalleryPhotos,
      feedbackEnabled: checklist.feedbackEnabled,
      feedbackRequired: checklist.feedbackRequired,
      feedbackLayout: parseFeedbackLayout(checklist.feedbackLayout),
      appearance: sanitizeAppearance(checklist.appearance),
      allowSkipAll: checklist.allowSkipAll,
      showNumbering: checklist.showNumbering ?? true,
      showPointsToLearner: checklist.showPointsToLearner ?? false,
      signatureRequired: checklist.signatureRequired ?? false, ...taskSettings(checklist),
      itemGroups: checklist.itemGroups?.map((group) => ({ ...group })),
      items: items.map((item) => ({ ...item })),
    };
  }

  /** PR 405: freezes the options of the answer sets the feedback layout points at into the runtime checklist. */
  async withFeedbackAnswerSets(runtime: ChecklistRuntime, organizationId: string): Promise<ChecklistRuntime> {
    const layout = runtime.feedbackLayout ?? null;
    if (!layout) return { ...runtime, feedbackAnswerSets: {} };
    return { ...runtime, feedbackAnswerSets: pickAnswerSets(layout, await this.answerSetService.loadForLayout(organizationId, layout)) };
  }

  buildTemplateSnapshot(checklist: ChecklistRuntime): ChecklistTemplateSnapshot {
    return {
      version: CHECKLIST_SNAPSHOT_VERSION,
      checklist: {
        ...checklist,
        itemGroups: checklist.itemGroups?.map((group) => ({ ...group })),
        scaleLevels: checklist.scaleLevels?.map((level) => ({ ...level })) ?? null,
        items: checklist.items.map((item) => ({
          ...item,
          scale: item.scale ? { ...item.scale, levels: item.scale.levels.map((level) => ({ ...level })) } : item.scale,
        })),
      },
    };
  }

  parseTemplateSnapshot(value: Prisma.JsonValue | null | undefined): ChecklistTemplateSnapshot | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }

    const snapshot = value as unknown as Partial<ChecklistTemplateSnapshot>;
    if (snapshot.version !== CHECKLIST_SNAPSHOT_VERSION || !isSnapshotChecklist(snapshot.checklist)) {
      return null;
    }

    return snapshot as ChecklistTemplateSnapshot;
  }

  private getStoredSnapshot(instance: SnapshotRuntimeRef): ChecklistTemplateSnapshot | null {
    if (instance.templateSnapshot == null) {
      return null;
    }

    if (instance.snapshotVersion !== CHECKLIST_SNAPSHOT_VERSION) {
      throw new BadRequestException('Unsupported checklist assignment snapshot version');
    }

    const snapshot = this.parseTemplateSnapshot(instance.templateSnapshot);
    if (!snapshot) {
      throw new BadRequestException('Invalid checklist assignment snapshot');
    }

    return snapshot;
  }

  async resolveRuntimeChecklist(instance: SnapshotRuntimeRef, organizationId: string): Promise<ChecklistRuntime> {
    const snapshot = this.getStoredSnapshot(instance);
    if (snapshot) {
      return snapshot.checklist;
    }

    const [checklist, items] = await Promise.all([
      this.prisma.checklist.findFirstOrThrow({
        where: { id: instance.checklistId, organizationId },
        select: checklistWithGroupsSelect,
      }),
      this.prisma.checklistItem.findMany({
        where: { checklistId: instance.checklistId, deletedAt: null },
        orderBy: { order: 'asc' },
        select: {
          id: true,
          checklistId: true,
          order: true,
          text: true,
          points: true,
          isRequired: true,
          photoRequired: true,
          weight: true,
          allowSkip: true,
          autoSkipUnanswered: true,
          scaleId: true,
          description: true,
          descriptionEnabled: true,
          noteRule: true,
          noteAnswers: true,
          noteRequired: true,
          ...ITEM_ANSWER_SELECT,
          groupId: true,
        },
      }),
    ]);

    const itemsWithScale = await this.attachItemScales(this.prisma, organizationId, items);
    return this.toRuntimeChecklist(checklist, itemsWithScale);
  }

  presentInstance(instance: SnapshotInstance) {
    const snapshot = this.getStoredSnapshot(instance);
    // PR 330: the strictness settings come from the frozen snapshot only (a snapshot taken before
    // they existed reads as false), never from the live checklist, so editing a checklist later
    // can't change how an already-assigned instance behaves.
    const checklist = snapshot
      ? {
          ...instance.checklist,
          ...snapshot.checklist,
          // A historical snapshot without groups must not borrow today's live group names.
          itemGroups: snapshot.checklist.itemGroups ?? [],
          allowFinishIncomplete: snapshot.checklist.allowFinishIncomplete ?? false,
          forbidGalleryPhotos: snapshot.checklist.forbidGalleryPhotos ?? false,
          feedbackEnabled: snapshot.checklist.feedbackEnabled ?? true,
          feedbackRequired: snapshot.checklist.feedbackRequired ?? false,
          feedbackLayout: snapshot.checklist.feedbackLayout ?? null,
          appearance: snapshot.checklist.appearance ?? null,
          feedbackAnswerSets: snapshot.checklist.feedbackAnswerSets ?? {},
          allowSkipAll: snapshot.checklist.allowSkipAll ?? false,
          showNumbering: snapshot.checklist.showNumbering ?? true,
          showPointsToLearner: snapshot.checklist.showPointsToLearner ?? false,
          signatureRequired: snapshot.checklist.signatureRequired ?? false, ...taskSettings(snapshot.checklist),
        }
      : instance.checklist;

    return {
      id: instance.id,
      organizationId: instance.organizationId,
      checklistId: instance.checklistId,
      userId: instance.userId,
      isGuest: instance.user?.email === GUEST_USER_EMAIL,
      guestName: instance.guestName,
      assignedBy: instance.assignedBy,
      reviewerId: instance.reviewerId,
      reviewAssignedAt: instance.reviewAssignedAt,
      reviewAssignedBy: instance.reviewAssignedBy,
      status: instance.status,
      totalScore: instance.totalScore,
      maxScore: instance.maxScore,
      percentage: instance.percentage,
      passed: instance.passed,
      scored: instance.scored,
      dueAt: instance.dueAt,
      submittedAt: instance.submittedAt,
      completedAt: instance.completedAt,
      ...presentSignature(instance),
      createdAt: instance.createdAt,
      updatedAt: instance.updatedAt,
      checklist,
      results: instance.results,
    };
  }
}
