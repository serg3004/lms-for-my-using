import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { runSerializableWithRetry } from '../departments/public.js';
import type { ChecklistSessionOpening } from './checklist-session-opening.js';
import { ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE, type ChecklistsService } from './checklists.service.js';
import type { BulkCreateChecklistSessionInput } from './checklists.schemas.js';

type Outcome = { learnerId: string; status: 'created' | 'skipped' | 'failed'; sessionId?: string; reason?: string };

type Batch = {
  organizationId: string;
  input: BulkCreateChecklistSessionInput;
  actorId: string;
  schedules: Map<string, NonNullable<BulkCreateChecklistSessionInput['schedules']>[number]>;
  alreadyNotified: Set<string>;
};

/**
 * Bulk create (PR 292): each recipient becomes an independent (ChecklistInstance,
 * ChecklistSession) pair -- one recipient's failure (e.g. already has an active assignment for
 * this checklist) never blocks the others, mirroring ChecklistsService.bulkAssignChecklist's
 * partial-success shape. `learnerScope` is the caller's effective-team scope (same as the
 * participant picker): a learnerId outside it is rejected here, not just hidden from the picker
 * UI -- a manager can't bypass the scoped picker by posting an arbitrary in-tenant learner id.
 * Each recipient's instance+session pair is created in one transaction so a session-creation
 * failure never leaves an orphaned active assignment behind.
 */
export class ChecklistSessionBulk {
  constructor(
    private readonly prisma: PrismaService,
    private readonly opening: ChecklistSessionOpening,
    private readonly auditLog: AuditLogService,
    private readonly checklistsService: ChecklistsService,
  ) {}

  async bulkCreate(
    ...args: [
      organizationId: string, input: BulkCreateChecklistSessionInput, actorId: string, learnerScope: Prisma.UserWhereInput,
      requireAllLearnersInScope?: boolean,
    ]
  ) {
    const [organizationId, input, actorId, learnerScope, requireAll = false] = args;
    const allowedLearnerIds = await this.allowedLearners(organizationId, input, learnerScope, requireAll);
    const batch: Batch = { organizationId, input, actorId, schedules: new Map(input.schedules?.map((schedule) => [schedule.learnerId, schedule])), alreadyNotified: new Set() };

    const results: Outcome[] = [];
    for (const learnerId of input.learnerIds) {
      results.push(allowedLearnerIds.has(learnerId)
        ? await this.createForLearner(batch, learnerId)
        : { learnerId, status: 'failed', reason: 'Learner is outside your scope' });
    }
    const counted = (status: Outcome['status']) => results.filter((r) => r.status === status).length;

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_session.bulk_created',
      targetType: 'checklist',
      targetId: input.checklistId,
      summary: `Bulk-created checklist sessions for ${input.learnerIds.length} recipient(s)`,
      metadata: { created: counted('created'), total: input.learnerIds.length },
    });

    return { created: counted('created'), skipped: counted('skipped'), failed: counted('failed'), results };
  }

  /** Request-level checks, then the recipients the caller may reach. */
  private async allowedLearners(organizationId: string, input: BulkCreateChecklistSessionInput, learnerScope: Prisma.UserWhereInput, requireAll: boolean) {
    await this.opening.assertValidObserver(this.prisma, input.observerId, organizationId, { checklistId: input.checklistId });
    if (input.learnerIds.some((id) => id.toLowerCase() === input.observerId.toLowerCase())) {
      throw new BadRequestException('An employee cannot observe their own session');
    }
    if (requireAll && !await this.prisma.checklist.findFirst({
      where: { id: input.checklistId, organizationId, deletedAt: null }, select: { id: true },
    })) {
      throw new NotFoundException('Checklist not found');
    }

    const allowed = await this.prisma.user.findMany({
      where: { organizationId, id: { in: input.learnerIds }, deletedAt: null, status: 'active', AND: [learnerScope] },
      select: { id: true },
    });
    const allowedIds = new Set(allowed.map((u) => u.id));

    // Own-create requests must not create a partial batch when any UUID is inaccessible.
    if (requireAll && input.learnerIds.some((id) => !allowedIds.has(id))) {
      throw new NotFoundException('Learner not found');
    }
    return allowedIds;
  }

  /** One recipient's assignment and session, created together or not at all. */
  private async createForLearner(batch: Batch, learnerId: string): Promise<Outcome> {
    const { organizationId, input, actorId, alreadyNotified } = batch;
    const schedule = batch.schedules.get(learnerId);
    const scheduledAt = schedule?.scheduledAt ?? input.scheduledAt;
    try {
      // Retry each atomic assignment/session pair independently. Concurrent retries must
      // observe the winning active assignment rather than create a second one.
      const session = await runSerializableWithRetry(this.prisma, async (tx) => {
        const instance = await this.checklistsService.assignChecklist(input.checklistId, organizationId, { userId: learnerId }, actorId, tx);
        return this.opening.createSessionInTransaction(tx, {
          organizationId,
          instanceId: instance.id,
          observerId: input.observerId,
          scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
          durationMinutes: schedule?.durationMinutes !== undefined ? schedule.durationMinutes : input.durationMinutes,
          locationCapturePolicy: input.locationCapturePolicy,
          timezone: schedule?.timezone ?? input.timezone,
          actorId,
        }, { bulk: true, alreadyNotified });
      });
      // Only advance this set after a recipient transaction commits: a Serializable retry must never remember
      // notifications whose transaction rolled back. The observer gets one notice for the batch, anchored to its
      // first successfully created session and linking to the list.
      alreadyNotified.add(learnerId);
      alreadyNotified.add(input.observerId);
      return { learnerId, status: 'created', sessionId: session.id };
    } catch (error) {
      // Only the per-recipient active-assignment conflict is skippable -- any other BadRequestException (e.g.
      // "checklist is not published") applies identically to every recipient and must abort the whole batch.
      if (error instanceof BadRequestException && error.message === ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE) {
        return { learnerId, status: 'skipped', reason: error.message };
      }
      if (error instanceof NotFoundException) return { learnerId, status: 'failed', reason: error.message };
      throw error;
    }
  }
}
