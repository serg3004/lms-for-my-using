import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { runSerializableWithRetry } from '../departments/public.js';
import { upsertPreStartReminder } from './checklist-session-reminders.js';
import { eligibleObserverScope } from './checklist-observer-eligibility.js';
import { loadEffectiveSettings } from './checklist-settings-overrides.js';
import { notifySessionChange } from './checklist-session-notifications.js';
import { ChecklistsService } from './checklists.service.js';
import type { CreateChecklistSessionInput } from './checklists.schemas.js';
import { type ChecklistSessionView, present } from './checklist-session-view.js';
import type { ChecklistSessionReplays } from './checklist-session-replays.js';

/** Appointing checks: one or many. */
export class ChecklistSessionOpening {
  constructor(
    private readonly prisma: PrismaService,
    private readonly replays: ChecklistSessionReplays,
    private readonly auditLog: AuditLogService,
    private readonly checklistsService: ChecklistsService,
  ) {}

  /**
   * PR 301: wrapped in a Serializable transaction (not a plain one) so the idempotency-key
   * check-then-write below is itself race-safe, same as every other lifecycle mutation. A retry
   * carrying the same `idempotencyKey` replays the first call's stored response instead of
   * relying solely on the instance-scoped unique constraint below, which only ever produces a
   * 409 -- not the original success payload -- on a second attempt.
   */
  async create(organizationId: string, input: CreateChecklistSessionInput, actorId: string, learnerScope: Prisma.UserWhereInput = {}) {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: input.instanceId, organizationId, deletedAt: null, user: { organizationId, deletedAt: null, status: 'active', AND: [learnerScope] } },
      select: { id: true },
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');

    try {
      const { session: result, created } = await runSerializableWithRetry(this.prisma, async (tx) => {
        const cached = await this.replays.findIdempotentResponse<ChecklistSessionView>(tx, organizationId, 'session.create', input.idempotencyKey);
        if (cached) {
          if (cached.instanceId !== input.instanceId || cached.observerId !== input.observerId) {
            throw new ConflictException('Idempotency key belongs to another session creation');
          }
          return { session: cached, created: false };
        }

        const session = await this.createSessionInTransaction(tx, {
          organizationId,
          instanceId: input.instanceId,
          observerId: input.observerId,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          durationMinutes: input.durationMinutes,
          locationCapturePolicy: input.locationCapturePolicy,
          timezone: input.timezone,
          actorId,
        });

        const presented = present(session);
        await this.replays.recordIdempotentResponse(tx, organizationId, 'session.create', input.idempotencyKey, presented);
        return { session: presented, created: true };
      });
      if (created) {
        await this.auditLog.record({ organizationId, actorId, action: 'checklist_session.created',
          targetType: 'checklist_session', targetId: result.id, summary: 'Created checklist session',
          metadata: { instanceId: input.instanceId, observerId: input.observerId } });
      }
      return result;
    } catch (error) {
      if (this.isUniqueConstraintViolation(error, 'instance_id')) {
        // PostgreSQL can report a unique violation instead of a serialization failure when
        // identical creations race. The winner committed its response in the same transaction.
        // Replay only that exact creation; unrelated keys/observers retain the normal 409.
        const cached = await this.replays.findIdempotentResponse<ChecklistSessionView>(this.prisma, organizationId, 'session.create', input.idempotencyKey);
        if (cached?.instanceId === input.instanceId && cached.observerId === input.observerId) return cached;
        throw new ConflictException('This checklist assignment already has a session');
      }
      throw error;
    }
  }

  /** Shared by create/bulkCreate/repeat: create the session row + `created` event + pre_start reminder. */
  async createSessionInTransaction(
    tx: Prisma.TransactionClient,
    input: {
      organizationId: string;
      instanceId: string;
      observerId: string;
      scheduledAt: Date | null;
      durationMinutes?: number | null;
      locationCapturePolicy?: CreateChecklistSessionInput['locationCapturePolicy'];
      timezone?: string;
      actorId: string;
    },
    notificationOptions: { bulk?: boolean; alreadyNotified?: ReadonlySet<string> } = {},
  ) {
    await this.assertValidObserver(tx, input.observerId, input.organizationId, { instanceId: input.instanceId });
    const employee = await tx.checklistInstance.findFirst({
      where: { id: input.instanceId, organizationId: input.organizationId, deletedAt: null },
      select: { userId: true, checklistId: true },
    });
    if (!employee) throw new NotFoundException('Checklist assignment not found');
    if (employee.userId.toLowerCase() === input.observerId.toLowerCase()) throw new BadRequestException('An employee cannot observe their own session');
    // PR 397: without an explicit choice the policy follows the sheet's geolocation setting, else the organization's.
    const locationCapturePolicy = input.locationCapturePolicy ?? (await loadEffectiveSettings(tx, input.organizationId, employee.checklistId)).defaultGeolocationPolicy;

    const created = await tx.checklistSession.create({
      data: {
        organizationId: input.organizationId,
        instanceId: input.instanceId,
        observerId: input.observerId,
        scheduledAt: input.scheduledAt ?? undefined,
        durationMinutes: input.durationMinutes,
        locationCapturePolicy,
        timezone: input.timezone,
      },
    });

    await tx.checklistSessionEvent.create({
      data: { organizationId: input.organizationId, sessionId: created.id, eventType: 'created', actorUserId: input.actorId },
    });

    if (created.scheduledAt) {
      await upsertPreStartReminder(tx, { organizationId: input.organizationId, sessionId: created.id, scheduledAt: created.scheduledAt });
    }

    await notifySessionChange(tx, created, 'checklist_session_scheduled', notificationOptions);
    return created;
  }

  async assertValidObserver(
    tx: Prisma.TransactionClient,
    observerId: string,
    organizationId: string,
    sheet: { checklistId?: string; instanceId?: string } = {},
  ) {
    // PR 397: the sheet of the session decides whose override applies (resolved from the instance when only that is known).
    const checklistId = sheet.checklistId
      ?? (sheet.instanceId ? (await tx.checklistInstance.findFirst({ where: { id: sheet.instanceId, organizationId }, select: { checklistId: true } }))?.checklistId : undefined)
      ?? null;
    // Check eligibility when choosing/reassigning, never when conducting an existing session.
    const observer = await tx.user.findFirst({
      where: {
        AND: [{ id: observerId }, await eligibleObserverScope(tx, organizationId, checklistId)],
      },
      select: { id: true },
    });
    if (!observer) throw new BadRequestException('Observer is not eligible under the current workplace settings');
  }

  isUniqueConstraintViolation(error: unknown, columnHint: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002' &&
      JSON.stringify((error as { meta?: unknown }).meta ?? '').includes(columnHint)
    );
  }
}
