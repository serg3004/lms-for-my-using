import { BadRequestException, ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { ChecklistSession, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { runSerializableWithRetry } from '../departments/public.js';
import { suppressPendingReminders, upsertPreStartReminder } from './checklist-session-reminders.js';
import { CHECKLIST_SESSION_MESSAGE_NOTIFY_JOB, SESSION_MESSAGE_LIMIT, SESSION_MESSAGE_WINDOW_MS } from './checklist-session-message.js';
import { notifySessionChange } from './checklist-session-notifications.js';
import type { UpdateChecklistSessionInput } from './checklists.schemas.js';
import { STALE_WRITE_MESSAGE, present } from './checklist-session-view.js';
import type { ChecklistSessionOpening } from './checklist-session-opening.js';
import { outboxOrigin } from '../outbox/public.js';

type Changes = Omit<UpdateChecklistSessionInput, 'version'>;

function changedColumns(changes: Changes) {
  return {
    // PR 302: a fresh observer is presumed available -- reassigning clears whatever unavailability the *previous*
    // observer reported, so the "Заменить наблюдателя" CTA disappears the moment it's acted on.
    ...(changes.observerId !== undefined ? { observerId: changes.observerId, observerUnavailableReason: null, observerUnavailableAt: null } : {}),
    ...(changes.scheduledAt !== undefined ? { scheduledAt: changes.scheduledAt ? new Date(changes.scheduledAt) : null } : {}),
    ...(changes.durationMinutes !== undefined ? { durationMinutes: changes.durationMinutes } : {}),
    ...(changes.locationCapturePolicy !== undefined ? { locationCapturePolicy: changes.locationCapturePolicy } : {}),
    ...(changes.timezone !== undefined ? { timezone: changes.timezone } : {}),
  };
}

async function recordChangeEvents(
  tx: Prisma.TransactionClient,
  event: { organizationId: string; sessionId: string; actorUserId: string },
  changes: Changes,
) {
  await tx.checklistSessionEvent.create({ data: { ...event, eventType: 'rescheduled', metadata: changes as Prisma.InputJsonValue } });
  if (changes.observerId) {
    await tx.checklistSessionEvent.create({ data: { ...event, eventType: 'observer_reassigned', metadata: { observerId: changes.observerId } } });
  }
}

/** Participants hear about a new time, length, time zone or observer, not about the rest. */
function isWorthTelling(session: ChecklistSession, changes: Changes) {
  const scheduleChanged = changes.scheduledAt !== undefined &&
    (session.scheduledAt?.getTime() ?? null) !== (changes.scheduledAt ? new Date(changes.scheduledAt).getTime() : null);
  const durationChanged = changes.durationMinutes !== undefined && changes.durationMinutes !== session.durationMinutes;
  const timezoneChanged = changes.timezone !== undefined && changes.timezone !== session.timezone;
  return Boolean(scheduleChanged || durationChanged || timezoneChanged || changes.observerId);
}

/** Changing, removing and writing about an appointed check. */
export class ChecklistSessionChanges {
  constructor(
    private readonly prisma: PrismaService,
    private readonly opening: ChecklistSessionOpening,
    private readonly auditLog: AuditLogService,
  ) {}

  async update(sessionId: string, organizationId: string, input: UpdateChecklistSessionInput, actorId: string, scope: object) {
    const { version: expectedVersion, ...changes } = input;

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const session = await tx.checklistSession.findFirst({ where: { id: sessionId, organizationId, deletedAt: null, ...scope } });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.status !== 'scheduled') {
        throw new BadRequestException('Only a scheduled session can be updated or rescheduled');
      }
      if (session.version !== expectedVersion) throw new ConflictException(STALE_WRITE_MESSAGE);
      if (changes.observerId) await this.assertReassignment(tx, session, changes.observerId, organizationId);

      const result = await tx.checklistSession.updateMany({
        where: { id: sessionId, organizationId, version: expectedVersion, status: 'scheduled' },
        data: { ...changedColumns(changes), version: { increment: 1 } },
      });
      if (result.count !== 1) throw new ConflictException(STALE_WRITE_MESSAGE);

      if (changes.scheduledAt !== undefined) {
        await upsertPreStartReminder(tx, {
          organizationId,
          sessionId,
          scheduledAt: changes.scheduledAt ? new Date(changes.scheduledAt) : null,
        });
      }
      await recordChangeEvents(tx, { organizationId, sessionId, actorUserId: actorId }, changes);

      const updated = await tx.checklistSession.findUniqueOrThrow({ where: { id: sessionId } });
      if (isWorthTelling(session, changes)) {
        await notifySessionChange(tx, updated, 'checklist_session_rescheduled', { previousObserverId: changes.observerId ? session.observerId : undefined });
      }
      return present(updated);
    });
  }

  private async assertReassignment(tx: Prisma.TransactionClient, session: ChecklistSession, observerId: string, organizationId: string) {
    // Review fix (PR 302): reassigning to the *same* observer is never a real reassignment --
    // without this check it would still silently clear an unavailability report (and record a
    // no-op "observer_reassigned" event) even though nothing actually changed, letting an
    // admin dismiss a valid report without ever picking a replacement.
    if (observerId.toLowerCase() === session.observerId.toLowerCase()) {
      throw new BadRequestException('The new observer must be different from the current one');
    }
    await this.opening.assertValidObserver(tx, observerId, organizationId, { instanceId: session.instanceId });
    const employee = await tx.checklistInstance.findFirst({ where: { id: session.instanceId, organizationId, deletedAt: null }, select: { userId: true } });
    if (!employee) throw new NotFoundException('Checklist assignment not found');
    if (employee.userId.toLowerCase() === observerId.toLowerCase()) throw new BadRequestException('An employee cannot observe their own session');
  }

  /**
   * PR 333: soft-deletes a session that has not started. Started/completed/cancelled sessions are
   * never deleted (400) -- their results and lifecycle history are the record. The row, its events
   * and the audit entry stay (append-only); only `deletedAt` is set, and the untouched paired
   * assignment is soft-deleted in the same transaction so the employee is not left with an orphan
   * assignment. Pending reminders are suppressed so nothing fires for a deleted session.
   */
  async deleteSession(sessionId: string, organizationId: string, actorId: string, scope: object) {
    await runSerializableWithRetry(this.prisma, async (tx) => {
      const session = await tx.checklistSession.findFirst({
        where: { id: sessionId, organizationId, deletedAt: null, ...scope },
        select: { id: true, status: true, instanceId: true, observerId: true },
      });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.status !== 'scheduled') {
        throw new BadRequestException('Only a session that has not started can be deleted');
      }

      const now = new Date();
      const result = await tx.checklistSession.updateMany({
        where: { id: sessionId, organizationId, status: 'scheduled', deletedAt: null },
        data: { deletedAt: now, version: { increment: 1 } },
      });
      if (result.count !== 1) throw new ConflictException(STALE_WRITE_MESSAGE);

      await tx.checklistInstance.updateMany({
        where: { id: session.instanceId, organizationId, status: 'assigned', deletedAt: null },
        data: { deletedAt: now },
      });
      await suppressPendingReminders(tx, { organizationId, sessionId });
      await tx.checklistSessionEvent.create({ data: { organizationId, sessionId, eventType: 'deleted', actorUserId: actorId } });
      await notifySessionChange(tx, { ...session, organizationId }, 'checklist_session_deleted');
    });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_session.deleted',
      targetType: 'checklist_session',
      targetId: sessionId,
      summary: 'Deleted checklist session',
    });
  }

  /**
   * PR 333: "Write to the participant" -- an in-app Notification for the employee plus an outbox
   * event for best-effort email, both in one transaction. The notification carries only the
   * checklist title and the manager's text: never the observer's location captures, scores or
   * feedback. Capped per session so the button cannot be used to spam an employee.
   */
  async sendMessageToParticipant(sessionId: string, organizationId: string, message: string, actorId: string, scope: object) {
    const sent = await runSerializableWithRetry(this.prisma, async (tx) => {
      const session = await tx.checklistSession.findFirst({
        where: { id: sessionId, organizationId, deletedAt: null, ...scope },
        select: { id: true, status: true, instance: { select: { userId: true, checklist: { select: { title: true } } } } },
      });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.status === 'completed' || session.status === 'cancelled') {
        throw new BadRequestException('A message cannot be sent about a completed or cancelled session');
      }

      const recent = await tx.checklistSessionEvent.count({
        where: { organizationId, sessionId, eventType: 'message_sent', createdAt: { gte: new Date(Date.now() - SESSION_MESSAGE_WINDOW_MS) } },
      });
      if (recent >= SESSION_MESSAGE_LIMIT) {
        throw new HttpException('Too many messages for this session, try again later', HttpStatus.TOO_MANY_REQUESTS);
      }

      const recipientId = session.instance.userId;
      const notification = await tx.notification.create({
        data: {
          organizationId,
          userId: recipientId,
          type: 'checklist_session_message',
          data: { sessionId, checklistTitle: session.instance.checklist.title, message },
          link: '/learn/checklists',
        },
      });
      await tx.checklistSessionEvent.create({
        data: { organizationId, sessionId, eventType: 'message_sent', actorUserId: actorId, metadata: { notificationId: notification.id } },
      });
      await tx.outboxEvent.create({
        data: {
          ...outboxOrigin(),
          topic: CHECKLIST_SESSION_MESSAGE_NOTIFY_JOB,
          payload: { notificationId: notification.id, organizationId, sessionId, recipientId, checklistTitle: session.instance.checklist.title, message },
        },
      });
      return { notificationId: notification.id, recipientId };
    });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_session.message_sent',
      targetType: 'checklist_session',
      targetId: sessionId,
      summary: 'Sent a message to the session participant',
      metadata: { recipientId: sent.recipientId },
    });
    return { sent: true as const };
  }

  /**
   * PR 352: the assigned observer (any system role, via `checklistSessionsRunOwn`) reports
   * they can't conduct this session. An orthogonal business flag, not a lifecycle transition -- it
   * never touches `status` and so never blocks start/pause/resume/complete/cancel; it only surfaces
   * a "Заменить наблюдателя" CTA (`PATCH .../checklist-sessions/:id` with a new `observerId`,
   * `checklistSessionsManage`: admin/manager, already object-scoped via `sessionScope()`) for
   * whoever can reassign. Restricted to a still-`scheduled` session for the same reason reassignment
   * itself is (ADR: participants are frozen once a session starts, so there's nothing to reassign
   * after that point). Notifies every org admin -- computing "which managers have this learner in
   * their effective team" would need a reverse walk over ManagerGroup/DepartmentManager that
   * OrganizationAccessScopeService doesn't expose today; an honest, scoped choice rather than an
   * unreliable one (admin can always reassign regardless of team scope).
   */
  async markObserverUnavailable(
    ...args: [sessionId: string, organizationId: string, reason: string, expectedVersion: number, actorId: string, scope: object]
  ) {
    const [sessionId, organizationId, reason, expectedVersion, actorId, scope] = args;
    return runSerializableWithRetry(this.prisma, async (tx) => {
      const session = await tx.checklistSession.findFirst({ where: { id: sessionId, organizationId, deletedAt: null, ...scope } });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.observerId !== actorId) throw new NotFoundException('Checklist session not found');
      if (session.status !== 'scheduled') {
        throw new BadRequestException('Only a scheduled session\'s observer can be marked unavailable');
      }
      if (session.version !== expectedVersion) throw new ConflictException(STALE_WRITE_MESSAGE);

      const now = new Date();
      const result = await tx.checklistSession.updateMany({
        where: { id: sessionId, organizationId, version: expectedVersion, status: 'scheduled' },
        data: { observerUnavailableReason: reason, observerUnavailableAt: now, version: { increment: 1 } },
      });
      if (result.count !== 1) throw new ConflictException(STALE_WRITE_MESSAGE);

      await tx.checklistSessionEvent.create({
        data: { organizationId, sessionId, eventType: 'observer_marked_unavailable', actorUserId: actorId, metadata: { reason } },
      });

      const admins = await tx.membership.findMany({ where: { organizationId, role: 'admin' }, select: { userId: true } });
      if (admins.length > 0) {
        await tx.notification.createMany({
          data: admins.map((admin) => ({
            organizationId,
            userId: admin.userId,
            type: 'checklist_session_observer_unavailable',
            data: { sessionId, reason },
            link: `/admin/checklists/sessions/${sessionId}`,
          })),
        });
      }

      return present(await tx.checklistSession.findUniqueOrThrow({ where: { id: sessionId } }));
    });
  }
}
