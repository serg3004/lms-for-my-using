import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { GUEST_USER_EMAIL } from './checklist-public-access.js';
import { ChecklistQueueQuery } from './checklists.schemas.js';
import { expireDueChecklistInstances, isChecklistDeadlineReached } from './checklist-deadlines.js';
import { instanceWithSnapshotSelect } from './checklist-selects.js';
import type { ChecklistRuntimeReader } from './checklist-runtime-reader.js';

/** Reading assigned checks: one, lists, the review queue and their events. */
export class ChecklistInstanceReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runtime: ChecklistRuntimeReader,
  ) {}

  async getInstance(instanceId: string, organizationId: string) {
    let instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: instanceWithSnapshotSelect,
    });

    if (!instance) {
      throw new NotFoundException('Checklist assignment not found');
    }

    if (this.shouldExpire(instance.status, instance.dueAt, new Date())) {
      await expireDueChecklistInstances(this.prisma, { id: instanceId, organizationId }, new Date());
      instance = await this.prisma.checklistInstance.findFirst({
        where: { id: instanceId, organizationId, deletedAt: null },
        select: instanceWithSnapshotSelect,
      });
      if (!instance) throw new NotFoundException('Checklist assignment not found');
    }

    return this.runtime.presentInstance(instance);
  }

  private async listInstancesWithDeadlineRefresh(scope: { organizationId: string; userId?: string; checklistId?: string }) {
    let instances = await this.prisma.checklistInstance.findMany({
      where: { ...scope, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: instanceWithSnapshotSelect,
    });
    const now = new Date();

    if (instances.some((instance) => this.shouldExpire(instance.status, instance.dueAt, now))) {
      await expireDueChecklistInstances(this.prisma, scope, now);
      instances = await this.prisma.checklistInstance.findMany({
        where: { ...scope, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: instanceWithSnapshotSelect,
      });
    }

    return instances.map((instance) => this.runtime.presentInstance(instance));
  }

  shouldExpire(status: string, dueAt: Date | null, now: Date) {
    return (status === 'assigned' || status === 'in_progress') && isChecklistDeadlineReached(dueAt, now);
  }

  async listMyInstances(userId: string, organizationId: string) {
    return this.listInstancesWithDeadlineRefresh({ userId, organizationId });
  }

  async listInstancesForChecklist(checklistId: string, organizationId: string) {
    return this.listInstancesWithDeadlineRefresh({ checklistId, organizationId });
  }

  async listPendingReview(organizationId: string, userScope: object = {}) {
    const instances = await this.prisma.checklistInstance.findMany({
      where: { organizationId, status: 'submitted', deletedAt: null, ...userScope },
      orderBy: { submittedAt: 'asc' },
      select: instanceWithSnapshotSelect,
    });

    return instances.map((instance) => this.runtime.presentInstance(instance));
  }

  async searchReviewQueue(organizationId: string, reviewerId: string, query: ChecklistQueueQuery, userScope: object = {}) {
    const queueWhere: Prisma.ChecklistInstanceWhereInput = {
      organizationId, deletedAt: null, ...userScope,
      ...(query.assignment === 'mine' ? { reviewerId } : query.assignment === 'unassigned' ? { reviewerId: null } : {}),
      ...(query.checklistId ? { checklistId: query.checklistId } : {}),
      ...(query.learnerId ? { userId: query.learnerId } : {}),
      ...(query.status ? { status: query.status } : { status: 'submitted' }),
      ...(query.passed ? { passed: query.passed === 'true' } : {}),
      ...((query.from || query.to) ? { submittedAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } } : {}),
    };
    // PR 468: the guests filter narrows whatever the viewer's own scope already allows.
    const where: Prisma.ChecklistInstanceWhereInput = query.guests
      ? { AND: [queueWhere, { user: { email: query.guests === 'only' ? GUEST_USER_EMAIL : { not: GUEST_USER_EMAIL } } }] }
      : queueWhere;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.checklistInstance.findMany({ where, orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, select: instanceWithSnapshotSelect }),
      this.prisma.checklistInstance.count({ where }),
    ]);
    return { items: items.map((item) => this.runtime.presentInstance(item)), page: query.page, pageSize: query.pageSize, total };
  }

  async listEvents(instanceId: string, organizationId: string) {
    const exists = await this.prisma.checklistInstance.findFirst({ where: { id: instanceId, organizationId, deletedAt: null }, select: { id: true } });
    if (!exists) throw new NotFoundException('Checklist assignment not found');
    return this.prisma.checklistInstanceEvent.findMany({ where: { instanceId, organizationId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  /** PR 512: the same condition as the review of an answer. */
  async assertAwaitingReview(instanceId: string, organizationId: string) {
    const instance = await this.prisma.checklistInstance.findFirst({ where: { id: instanceId, organizationId, deletedAt: null }, select: { status: true } });
    if (!instance) throw new NotFoundException('Checklist assignment not found');
    if (instance.status !== 'submitted') throw new BadRequestException('This checklist assignment is not awaiting review');
  }
}
