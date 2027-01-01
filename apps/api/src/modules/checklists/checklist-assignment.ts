import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { resolveBulkRecipients } from './checklist-bulk-recipients.js';
import { ITEM_ANSWER_SELECT } from './checklist-item-fields.js';
import type { ChecklistRuntimeReader } from './checklist-runtime-reader.js';
import type { ChecklistScoring } from './checklist-scoring.js';
import { CHECKLIST_SNAPSHOT_VERSION, ACTIVE_INSTANCE_STATUSES, ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE, checklistWithGroupsSelect, instanceSelect } from './checklist-selects.js';
import type { AssignChecklistInput, BulkAssignChecklistInput } from './checklists.schemas.js';

type Client = Prisma.TransactionClient | PrismaService;
type Sheet = Prisma.ChecklistGetPayload<{ select: typeof checklistWithGroupsSelect }>;

/** Giving a check to a person and naming the reviewer. */
export class ChecklistAssignment {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runtime: ChecklistRuntimeReader,
    private readonly scoring: ChecklistScoring,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * `db` lets a caller (e.g. ChecklistSessionService.repeat/bulkCreate) run this inside its own
   * outer transaction, so the new ChecklistInstance and its paired ChecklistSession commit or
   * roll back together -- never an orphaned active assignment left behind by a session-creation
   * failure. Defaults to `this.prisma` (its own transaction below) for the standalone caller.
   * `allowParallelActive` (PR 465): many guests share one service user, so their parallel passes of one sheet are
   * not a conflict.
   */
  async assignChecklist(
    ...args: [
      checklistId: string,
      organizationId: string,
      input: AssignChecklistInput,
      assignedBy: string,
      db?: Client,
      options?: { allowParallelActive?: boolean },
    ]
  ) {
    const [checklistId, organizationId, input, assignedBy, db = this.prisma, options = {}] = args;
    const checklist = await this.findPublished(db, checklistId, organizationId);
    await this.assertAssignable(db, checklist.id, organizationId, input.userId, options.allowParallelActive);
    const { runtimeChecklist, templateSnapshot } = await this.freeze(db, checklist, organizationId);

    const data = {
      organizationId,
      checklistId,
      userId: input.userId,
      assignedBy,
      maxScore: this.scoring.computeMaxScore(runtimeChecklist.items, runtimeChecklist),
      templateSnapshot,
      snapshotVersion: CHECKLIST_SNAPSHOT_VERSION,
      dueAt: input.dueAt ? new Date(input.dueAt) : undefined,
    };
    // Already inside a caller-managed transaction (`db` is a TransactionClient) -- run in place
    // rather than nesting a second transaction, which Prisma does not support.
    const create = (transaction: Client) => this.createInstance(transaction, data, input.reviewerId);
    const instance = db === this.prisma ? await this.prisma.$transaction((tx) => create(tx)) : await create(db);

    // AuditLogService writes through the root Prisma client, not `db` -- it can't participate in
    // a caller-managed transaction. Recording here unconditionally would log a "checklist_instance
    // assigned" entry that survives even if the caller's outer transaction later rolls back this
    // very instance (e.g. repeatSession/bulkCreate failing at the session-creation step). Only
    // audit when this call ran (and already committed) its own transaction; a caller running us
    // inside its own transaction is responsible for its own post-commit audit entry.
    if (db === this.prisma) {
      await this.auditLog.record({
        organizationId,
        actorId: assignedBy,
        action: 'checklist_instance.assigned',
        targetType: 'checklist_instance',
        targetId: instance.id,
        summary: `Assigned checklist ${checklist.title} to user`,
        metadata: { checklistId, userId: input.userId },
      });
    }

    return instance;
  }

  async bulkAssignChecklist(
    ...args: [checklistId: string, organizationId: string, input: BulkAssignChecklistInput, assignedBy: string, actorRoles: string[]]
  ) {
    const [checklistId, organizationId, input, assignedBy, actorRoles] = args;
    const checklist = await this.findPublished(this.prisma, checklistId, organizationId);
    const recipients = await resolveBulkRecipients(this.prisma, organizationId, input.targets, assignedBy, actorRoles);
    const { runtimeChecklist, templateSnapshot } = await this.freeze(this.prisma, checklist, organizationId);
    const dueAt = input.dueAt ? new Date(input.dueAt) : undefined;

    return this.prisma.$transaction(async (transaction) => {
      const active = recipients.length === 0 ? [] : await transaction.checklistInstance.findMany({
        where: { checklistId, organizationId, userId: { in: recipients }, status: { in: [...ACTIVE_INSTANCE_STATUSES] }, deletedAt: null },
        select: { userId: true },
      });
      const activeIds = new Set(active.map(({ userId }) => userId));
      const createFor = recipients.filter((id) => !activeIds.has(id));
      if (createFor.length > 0) {
        await transaction.checklistInstance.createMany({ data: createFor.map((userId) => ({
          organizationId, checklistId, userId, assignedBy,
          maxScore: this.scoring.computeMaxScore(runtimeChecklist.items, runtimeChecklist),
          templateSnapshot, snapshotVersion: CHECKLIST_SNAPSHOT_VERSION, dueAt,
        })) });
      }
      return { created: createFor.length, skippedActive: activeIds.size, resolvedRecipients: recipients.length, recipientCount: recipients.length };
    });
  }

  async assignReviewer(instanceId: string, organizationId: string, reviewerId: string | null, actorUserId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const instance = await transaction.checklistInstance.findFirst({ where: { id: instanceId, organizationId, deletedAt: null }, select: { id: true, status: true } });
      if (!instance) throw new NotFoundException('Checklist assignment not found');
      if (reviewerId) await this.assertValidReviewer(transaction, reviewerId, organizationId);
      const updated = await transaction.checklistInstance.update({ where: { id: instanceId }, data: { reviewerId, reviewAssignedAt: reviewerId ? new Date() : null, reviewAssignedBy: reviewerId ? actorUserId : null }, select: instanceSelect });
      await transaction.checklistInstanceEvent.create({ data: { organizationId, instanceId, eventType: 'reviewer_assigned', actorUserId, metadata: { reviewerId } } });
      return updated;
    });
  }

  private async findPublished(db: Client, checklistId: string, organizationId: string): Promise<Sheet> {
    const checklist = await db.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: checklistWithGroupsSelect,
    });
    if (!checklist) throw new NotFoundException('Checklist not found');
    if (checklist.status !== 'published') throw new BadRequestException('Cannot assign a checklist that is not published');
    return checklist;
  }

  private async assertAssignable(db: Client, checklistId: string, organizationId: string, userId: string, allowParallelActive = false) {
    const user = await db.user.findFirst({ where: { id: userId, organizationId, deletedAt: null }, select: { id: true } });
    if (!user) throw new NotFoundException('User not found');
    if (allowParallelActive) return;
    const active = await db.checklistInstance.findFirst({
      where: { checklistId, userId, status: { in: [...ACTIVE_INSTANCE_STATUSES] }, deletedAt: null },
      select: { id: true },
    });
    if (active) throw new BadRequestException(ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE);
  }

  /** The sheet as it is now, which the new check keeps even when the sheet is edited later. */
  private async freeze(db: Client, checklist: Sheet, organizationId: string) {
    const items = await db.checklistItem.findMany({
      where: { checklistId: checklist.id, organizationId, deletedAt: null },
      orderBy: { order: 'asc' },
      select: { id: true, checklistId: true, order: true, text: true, points: true, isRequired: true, photoRequired: true, weight: true, allowSkip: true, autoSkipUnanswered: true, scaleId: true, description: true, descriptionEnabled: true, noteRule: true, noteAnswers: true, noteRequired: true, ...ITEM_ANSWER_SELECT, groupId: true },
    });
    const itemsWithScale = await this.runtime.attachItemScales(db, organizationId, items);
    const runtimeChecklist = await this.runtime.withFeedbackAnswerSets(this.runtime.toRuntimeChecklist(checklist, itemsWithScale), organizationId);
    const templateSnapshot = this.runtime.buildTemplateSnapshot(runtimeChecklist) as unknown as Prisma.InputJsonValue;
    return { runtimeChecklist, templateSnapshot };
  }

  private async createInstance(db: Client, data: Prisma.ChecklistInstanceUncheckedCreateInput, reviewerId: string | null | undefined) {
    const { organizationId, assignedBy } = data;
    if (reviewerId) await this.assertValidReviewer(db, reviewerId, organizationId);
    const instance = await db.checklistInstance.create({
      data: { ...data, reviewerId, reviewAssignedAt: reviewerId ? new Date() : undefined, reviewAssignedBy: reviewerId ? assignedBy : undefined },
      select: instanceSelect,
    });
    await db.checklistInstanceEvent.create({ data: {
      organizationId, instanceId: instance.id, eventType: 'assigned', actorUserId: assignedBy,
      metadata: reviewerId ? { reviewerId } : undefined,
    } });
    return instance;
  }

  private async assertValidReviewer(transaction: Prisma.TransactionClient, reviewerId: string, organizationId: string) {
    const reviewer = await transaction.user.findFirst({ where: { id: reviewerId, organizationId, deletedAt: null, memberships: { some: { role: { in: ['admin', 'manager', 'instructor', 'mentor'] }, organizationId } } }, select: { id: true } });
    if (!reviewer) throw new BadRequestException('Reviewer is not eligible to review checklists');
  }
}
