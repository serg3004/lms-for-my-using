import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { parseFeedbackLayout } from './checklist-feedback-layout.js';
import { assertInputModesAllowed } from './checklist-input-modes.js';
import { markGuestPassesDisabled, publicAccessOffData } from './checklist-public-access.js';
import { MAX_PINNED_CHECKLISTS, PINNED_LIMIT_MESSAGE, staffChecklistSelect, assertFeedbackSettingsConsistent } from './checklist-selects.js';
import { assertObserversBelongToOrganization, overridesToColumns, presentStaffChecklist } from './checklist-settings-overrides.js';
import { assertTaskAssignee } from './checklist-task-settings.js';
import type { ScaleLevel, UpdateChecklistInput } from './checklists.schemas.js';

const currentSettingsSelect = {
  id: true, scoringMode: true, scaleLevels: true, accessMode: true, status: true, pinned: true, publicAccess: true,
  feedbackEnabled: true, feedbackRequired: true, feedbackLayout: true, dictationMode: true, voiceNotesMode: true,
} as const;

type Current = Prisma.ChecklistGetPayload<{ select: typeof currentSettingsSelect }>;

/** An absent field stays as it is; `null` clears a stored JSON value. */
const jsonColumn = (name: string, value: unknown) =>
  value === undefined ? {} : { [name]: value === null ? Prisma.JsonNull : (value as Prisma.InputJsonValue) };

function settingsColumns(input: UpdateChecklistInput): Prisma.ChecklistUpdateInput {
  const { scaleLevels, contextFields, moduleSettings, feedbackLayout, appearance, ...rest } = input;
  delete rest.pinned;
  return {
    ...rest,
    ...(moduleSettings ? overridesToColumns(moduleSettings) : {}),
    ...jsonColumn('scaleLevels', scaleLevels),
    ...jsonColumn('contextFields', contextFields),
    ...jsonColumn('feedbackLayout', feedbackLayout),
    ...jsonColumn('appearance', appearance),
  } as Prisma.ChecklistUpdateInput;
}

/**
 * PR 354: the pinned value to store, or undefined to leave it alone. Pinning needs a published
 * `free` checklist (400 otherwise); a checklist that stops being free or published is unpinned
 * automatically, and unpinning is always allowed.
 */
function resolvePinned(current: Current, input: UpdateChecklistInput): boolean | undefined {
  const nextMode = input.accessMode ?? current.accessMode;
  const nextStatus = input.status ?? current.status;
  if (nextMode === 'free' && nextStatus === 'published') return input.pinned;
  if (input.pinned === true && !current.pinned) {
    throw new BadRequestException('Only a published free checklist can be pinned');
  }
  return current.pinned ? false : undefined;
}

/** PR 464: a sheet that stops being published and free closes its public entry (the token is kept, never shown). */
function closesPublicEntry(current: Current, input: UpdateChecklistInput) {
  const stillEligible = (input.accessMode ?? current.accessMode) === 'free' && (input.status ?? current.status) === 'published';
  return !stillEligible && current.publicAccess !== 'off';
}

/** Changing a sheet's own settings. */
export class ChecklistSettingsUpdate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly answerSetService: ChecklistAnswerSetService,
    private readonly auditLog: AuditLogService,
  ) {}

  async updateChecklist(checklistId: string, organizationId: string, input: UpdateChecklistInput, actorId: string | null = null) {
    const current = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: currentSettingsSelect,
    });
    if (!current) throw new NotFoundException('Checklist not found');
    await assertTaskAssignee(this.prisma, organizationId, input.taskAssigneeId);
    await assertInputModesAllowed(this.prisma, organizationId, input, current);
    assertFeedbackSettingsConsistent(input.feedbackEnabled ?? current.feedbackEnabled ?? true, input.feedbackRequired ?? current.feedbackRequired ?? false);
    const pinned = resolvePinned(current, input);
    await this.assertReferences(checklistId, organizationId, input, current);

    const closePublicEntry = closesPublicEntry(current, input);
    const updated = await this.updateWithPinLimit(checklistId, organizationId, pinned, {
      ...settingsColumns(input),
      ...(closePublicEntry ? publicAccessOffData(actorId, new Date()) : {}),
      ...(pinned !== undefined ? { pinned } : {}),
    });

    const audit = { organizationId, actorId, targetType: 'checklist', targetId: checklistId };
    await this.auditLog.record({ ...audit, action: 'checklist.updated', summary: `Updated checklist ${updated.title}`, metadata: { fields: Object.keys(input) } });
    if (closePublicEntry) {
      await markGuestPassesDisabled(this.prisma, organizationId, [checklistId], 'sheet_closed');
      await this.auditLog.record({
        ...audit,
        action: 'checklist.public_access.updated',
        summary: `Public entry closed for checklist ${updated.title}`,
        metadata: { previousAccess: current.publicAccess, access: 'off', reason: 'sheet_not_free_published' },
      });
    }

    return presentStaffChecklist(updated);
  }

  private async assertReferences(checklistId: string, organizationId: string, input: UpdateChecklistInput, current: Current) {
    if (input.status === 'published') {
      await this.ensurePublishable(
        checklistId,
        organizationId,
        input.scoringMode ?? current.scoringMode,
        input.scaleLevels ?? (current.scaleLevels as ScaleLevel[] | null),
      );
    }
    if (input.feedbackLayout !== undefined) {
      await this.answerSetService.assertLayoutReferences(organizationId, input.feedbackLayout, parseFeedbackLayout(current.feedbackLayout));
    }
    const observers = input.moduleSettings?.observers;
    if (observers) await assertObserversBelongToOrganization(this.prisma, organizationId, observers.userIds);
  }

  /** Pinning takes a per-organization lock so two parallel requests cannot both pass the limit check. */
  private async updateWithPinLimit(checklistId: string, organizationId: string, pinned: boolean | undefined, data: Prisma.ChecklistUpdateInput) {
    if (pinned !== true) {
      return this.prisma.checklist.update({ where: { id: checklistId, organizationId }, data, select: staffChecklistSelect });
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('checklist-pin'), hashtext(${organizationId}))`;
      const others = await tx.checklist.count({
        where: { organizationId, deletedAt: null, status: 'published', accessMode: 'free', pinned: true, id: { not: checklistId } },
      });
      if (others >= MAX_PINNED_CHECKLISTS) throw new ConflictException(PINNED_LIMIT_MESSAGE);
      return tx.checklist.update({ where: { id: checklistId, organizationId }, data, select: staffChecklistSelect });
    });
  }

  private async ensurePublishable(checklistId: string, organizationId: string, scoringMode: string, scaleLevels: ScaleLevel[] | null | undefined) {
    const items = await this.prisma.checklistItem.findMany({
      where: { checklistId, organizationId, deletedAt: null },
      select: { id: true, scaleId: true },
    });

    if (items.length === 0) {
      throw new BadRequestException('Cannot publish checklist: it has no items');
    }

    if (scoringMode === 'scale' && (!scaleLevels || scaleLevels.length < 2)) {
      throw new BadRequestException('Cannot publish checklist: scale scoring mode requires at least 2 levels');
    }

    // PR 293: a criterion referencing an archived reusable ChecklistScale can never be part of a
    // *new* publication -- an already-published checklist keeps working (its instances snapshot
    // whatever the scale looked like at assignment time regardless of later archival).
    const referencedScaleIds = [...new Set(items.map((item) => item.scaleId).filter((id): id is string => id != null))];
    if (referencedScaleIds.length === 0) return;
    const archivedScale = await this.prisma.checklistScale.findFirst({
      where: { id: { in: referencedScaleIds }, organizationId, status: 'archived' },
      select: { id: true, name: true },
    });
    if (archivedScale) {
      throw new BadRequestException(`Cannot publish checklist: a criterion references archived evaluation scale "${archivedScale.name}"`);
    }
  }
}
