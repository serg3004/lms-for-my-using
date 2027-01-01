import { NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { ChecklistAssignment } from './checklist-assignment.js';
import { ACTIVE_INSTANCE_STATUSES, instanceSelect } from './checklist-selects.js';
import { startableBy } from './checklist-self-place.js';

/** Free self-checks anybody of the organization may start. */
export class ChecklistFree {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: ChecklistAssignment,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * PR 353: catalog of published `free` checklists of the organization for any signed-in user.
   * Returns only what the catalog card needs (title, description, criteria count) -- never the
   * criteria themselves, which stay behind the per-checklist pre-session visibility rules --
   * plus the caller's own unfinished instance so the UI can offer "continue" instead of "start".
   */
  async listFreeChecklists(organizationId: string, userId: string) {
    const checklists = await this.prisma.checklist.findMany({
      where: { organizationId, deletedAt: null, status: 'published', accessMode: 'free' },
      orderBy: [{ pinned: 'desc' }, { title: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        description: true,
        pinned: true,
        coverUpdatedAt: true,
        _count: { select: { items: { where: { deletedAt: null } } } },
      },
    });
    const active = await this.activeByChecklist(organizationId, userId, checklists.map((checklist) => checklist.id));
    return checklists.map((checklist) => ({
      id: checklist.id,
      title: checklist.title,
      description: checklist.description,
      pinned: checklist.pinned,
      coverUpdatedAt: checklist.coverUpdatedAt,
      itemCount: checklist._count.items,
      activeInstanceId: active.get(checklist.id)?.id ?? null,
      activeInstanceStatus: active.get(checklist.id)?.status ?? null,
    }));
  }

  /** The newest unfinished check of each of these sheets that the caller has. */
  private async activeByChecklist(organizationId: string, userId: string, checklistIds: string[]) {
    const byChecklist = new Map<string, { id: string; status: string }>();
    if (checklistIds.length === 0) return byChecklist;
    const active = await this.prisma.checklistInstance.findMany({
      where: { organizationId, userId, deletedAt: null, status: { in: [...ACTIVE_INSTANCE_STATUSES] }, checklistId: { in: checklistIds } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, checklistId: true, status: true },
    });
    for (const instance of active) {
      if (!byChecklist.has(instance.checklistId)) byChecklist.set(instance.checklistId, instance);
    }
    return byChecklist;
  }

  /**
   * PR 353: a user starts a published `free` checklist for themselves. The subject is always the
   * caller (never taken from a request body). A second start while an unfinished instance exists
   * returns that instance instead of failing or creating a duplicate; a per-(checklist, user)
   * advisory lock serialises concurrent starts so two parallel requests cannot both pass the
   * "no active instance" check. Any other mode, status, tenant or deleted checklist is a 404.
   */
  async startFreeChecklist(checklistId: string, organizationId: string, userId: string, workplaceToken?: string) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null, status: 'published', ...(await startableBy(this.prisma, organizationId, checklistId, workplaceToken)) },
      select: { id: true, title: true },
    });
    if (!checklist) {
      throw new NotFoundException('Checklist not found');
    }
    const { instance, created } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${checklistId}), hashtext(${userId}))`;
      const existing = await tx.checklistInstance.findFirst({
        where: { checklistId, organizationId, userId, status: { in: [...ACTIVE_INSTANCE_STATUSES] }, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: instanceSelect,
      });
      if (existing) return { instance: existing, created: false };
      return { instance: await this.assignment.assignChecklist(checklistId, organizationId, { userId }, userId, tx), created: true };
    });

    if (created) {
      await this.auditLog.record({
        organizationId,
        actorId: userId,
        action: 'checklist_instance.started_free',
        targetType: 'checklist_instance',
        targetId: instance.id,
        summary: `Started free checklist ${checklist.title}`,
        metadata: { checklistId, userId },
      });
    }
    return instance;
  }
}
