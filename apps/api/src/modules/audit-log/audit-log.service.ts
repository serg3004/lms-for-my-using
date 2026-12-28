import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { maskIp } from '../../common/device-info.js';
import { getTelemetryContext } from '../../common/telemetry/telemetry-context.js';
import { PrismaService } from '../../database/prisma.service.js';
import { searchFilter, withPeopleAndNames } from './audit-log.targets.js';
import type { AuditLogAction } from './audit-log.actions.js';
import type { AuditLogQuery } from './audit-log.schemas.js';

const exportLimit = 5000;

export type { AuditLogAction };

export type RecordAuditLogInput = {
  organizationId: string;
  actorId: string | null;
  action: AuditLogAction;
  targetType: string;
  targetId?: string | null;
  summary: string;
  /** Never put secrets, tokens, or raw file/object keys here — this is read by any admin. */
  metadata?: Record<string, unknown>;
};

const REVIEW_LIMIT = 100;

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Best-effort write: a logging failure must never fail the mutation it describes,
   * so errors are caught and logged rather than propagated.
   */
  async record(input: RecordAuditLogInput): Promise<void> {
    try {
      await this.recordRequired(input);
    } catch (error) {
      this.logger.error(`Failed to record audit log entry (action=${input.action})`, error as Error);
    }
  }

  /** Read/export operations may require durable audit before releasing sensitive data. */
  async recordRequired(input: RecordAuditLogInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        summary: input.summary,
        metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        ipMasked: maskIp(getTelemetryContext()?.ip),
      },
    });
  }

  async list(organizationId: string, query: AuditLogQuery) {
    const skip = (query.page - 1) * query.pageSize;
    const where = {
      organizationId,
      ...(query.action ? { action: query.action } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.q ? await searchFilter(this.prisma, organizationId, query.q) : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items: await withPeopleAndNames(this.prisma, organizationId, items),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** Stage 27.19: the records that match the filters, up to `exportLimit`, for a file the administrator saves. */
  async export(organizationId: string, query: AuditLogQuery) {
    const items: Awaited<ReturnType<AuditLogService['list']>>['items'] = [];
    for (let page = 1; items.length < exportLimit; page += 1) {
      const chunk = await this.list(organizationId, { ...query, page, pageSize: 100 });
      items.push(...chunk.items);
      if (page * 100 >= chunk.total || chunk.items.length === 0) break;
    }
    return { items: items.slice(0, exportLimit) };
  }

  /** Distinct actions/target types seen recently, to populate filter dropdowns. */
  async listFilterOptions(organizationId: string) {
    const [actions, targetTypes] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { organizationId },
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
        take: REVIEW_LIMIT,
      }),
      this.prisma.auditLog.findMany({
        where: { organizationId },
        distinct: ['targetType'],
        select: { targetType: true },
        orderBy: { targetType: 'asc' },
        take: REVIEW_LIMIT,
      }),
    ]);
    // Stage 27.19: who made the changes, for the "all employees" filter.
    const actorRows = await this.prisma.auditLog.findMany({
      where: { organizationId, actorId: { not: null } },
      distinct: ['actorId'],
      select: { actorId: true },
      orderBy: { actorId: 'asc' },
      take: REVIEW_LIMIT,
    });
    const actorIds = actorRows.map((row) => row.actorId).filter((id): id is string => Boolean(id));
    const actorUsers = actorIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: actorIds }, organizationId }, select: { id: true, firstName: true, lastName: true, email: true }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] })
      : [];
    return {
      actions: actions.map((a) => a.action),
      targetTypes: targetTypes.map((t) => t.targetType),
      actors: actorUsers.map((user) => ({ id: user.id, name: `${user.lastName} ${user.firstName}`.trim() || user.email })),
    };
  }
}
