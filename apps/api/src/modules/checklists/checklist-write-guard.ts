import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { CHECKLIST_EXPIRED_MESSAGE, expireDueChecklistInstances, isChecklistDeadlineReached } from './checklist-deadlines.js';
import type { WritableInstance } from './checklist-selects.js';
import { assertSessionWritable } from './checklist-workplace-switch.js';

type Writer = { organizationId: string; requesterId: string; isPrivileged: boolean };
type EventType = 'item_answered' | 'photo_attached' | 'item_approved' | 'item_rejected';

/** What answering needs to know about the check it changes. */
const answeringSelect = {
  id: true,
  userId: true,
  status: true,
  dueAt: true,
  checklistId: true,
  templateSnapshot: true,
  snapshotVersion: true,
  signedAt: true,
  session: { select: { observerId: true, deletedAt: true } },
} as const;

/** Who may still change a check, and the history of what was changed. */
export class ChecklistWriteGuard {
  constructor(private readonly prisma: PrismaService) {}

  async findForAnswer(instanceId: string, organizationId: string) {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: answeringSelect,
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');
    return instance;
  }

  async assertInstanceWritable(...args: [instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean, now?: Date]) {
    const [instanceId, organizationId, requesterId, isPrivileged, now] = args;
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: { id: true, userId: true, status: true, dueAt: true, session: { select: { observerId: true, deletedAt: true } } },
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');
    await this.assertWritableInstance(instance, { organizationId, requesterId, isPrivileged }, now);
  }

  async assertWritableInstance(instance: WritableInstance, { organizationId, requesterId, isPrivileged }: Writer, now = new Date()) {
    const session = instance.session;
    if (session) await assertSessionWritable(this.prisma, session, organizationId, requesterId);
    if (!session && instance.userId !== requesterId && !isPrivileged) {
      throw new ForbiddenException('You can only fill out your own checklist assignment');
    }

    if (instance.status === 'expired') {
      throw new BadRequestException(CHECKLIST_EXPIRED_MESSAGE);
    }

    if (instance.status === 'submitted' || instance.status === 'completed') {
      throw new BadRequestException('This checklist assignment is no longer editable');
    }

    if (isChecklistDeadlineReached(instance.dueAt, now)) {
      await expireDueChecklistInstances(this.prisma, { id: instance.id, organizationId }, now);
      throw new BadRequestException(CHECKLIST_EXPIRED_MESSAGE);
    }
  }

  async recordMutationEvents(
    change: { organizationId: string; instanceId: string; actorUserId: string; itemId: string; eventType: EventType },
    previousStatus: string,
    nextStatus: string,
  ) {
    const { organizationId, instanceId, actorUserId } = change;
    const base = { organizationId, instanceId, actorUserId };
    const events: Prisma.ChecklistInstanceEventCreateManyInput[] = [change];
    if (previousStatus === 'assigned' && nextStatus !== 'assigned') events.push({ ...base, eventType: 'started' });
    if (previousStatus !== 'submitted' && nextStatus === 'submitted') events.push({ ...base, eventType: 'submitted' });
    if (previousStatus !== 'completed' && nextStatus === 'completed') events.push({ ...base, eventType: 'completed' });
    await this.prisma.checklistInstanceEvent.createMany({ data: events });
  }
}
