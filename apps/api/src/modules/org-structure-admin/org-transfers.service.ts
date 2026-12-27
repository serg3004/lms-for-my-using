import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { settlePeople, typedPositionId } from '../assignment-rules/public.js';
import { AuditLogService } from '../audit-log/public.js';
import { newOperationId, recordOrgStructureEvent } from '../departments/public.js';
import type { TransferInput } from './org-workspace.schemas.js';

const HISTORY_LIMIT = 200;

type TransferRow = { id: string; user_id: string; department_id: string; from_id: string; note: string | null; effective_from: Date };

/** Stage 28.8: moving people between departments and the history of such moves. */
@Injectable()
export class OrgTransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async transfer(organizationId: string, actorId: string, input: TransferInput) {
    const target = await this.prisma.department.findFirst({ where: { id: input.departmentId, organizationId, status: 'active' }, select: { id: true } });
    if (!target) throw new NotFoundException('Department not found');
    const userIds = [...new Set(input.userIds)];
    const known = await this.prisma.user.count({ where: { id: { in: userIds }, organizationId, deletedAt: null, status: { not: 'archived' } } });
    if (known !== userIds.length) throw new ConflictException('Some of the people cannot be moved');
    const moved: string[] = [];
    for (const userId of userIds) {
      if (await this.moveOne(organizationId, userId, input)) moved.push(userId);
    }
    await this.record(organizationId, actorId, input.departmentId, moved);
    return { moved: moved.length, skipped: userIds.length - moved.length };
  }

  private moveOne(organizationId: string, userId: string, input: TransferInput) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.departmentMembership.findFirst({
        where: { organizationId, userId, isPrimary: true, effectiveTo: null },
        select: { id: true, departmentId: true, positionId: true },
      });
      if (current?.departmentId === input.departmentId) return false;
      const now = new Date();
      if (current) await tx.departmentMembership.update({ where: { id: current.id }, data: { effectiveTo: now } });
      // An additional membership in the target becomes the main one instead of a second row.
      await tx.departmentMembership.updateMany({ where: { organizationId, userId, departmentId: input.departmentId, effectiveTo: null }, data: { effectiveTo: now } });
      await tx.departmentMembership.create({
        data: {
          organizationId, userId, departmentId: input.departmentId, isPrimary: true, effectiveFrom: now,
          positionId: current ? current.positionId : await typedPositionId(tx, organizationId, userId), note: input.note || null,
        },
      });
      return true;
    });
  }

  private async record(organizationId: string, actorId: string, departmentId: string, moved: string[]) {
    if (moved.length === 0) return;
    await recordOrgStructureEvent(this.prisma, {
      organizationId, actorId, entityType: 'department_membership', entityId: departmentId,
      eventType: 'department_membership.bulk_transferred', operationId: newOperationId(), metadata: { people: moved.length },
    });
    for (const userId of moved) {
      await this.auditLog.record({
        organizationId, actorId, action: 'user.department_changed', targetType: 'user', targetId: userId,
        summary: 'Moved user to another department', metadata: { toDepartmentId: departmentId },
      });
    }
    await settlePeople(this.prisma, organizationId, moved, 'move');
  }

  /** Every change of the main department, newest first; where the person came from is the previous main department. */
  async history(organizationId: string) {
    const rows = await this.prisma.$queryRaw<TransferRow[]>`
      SELECT id, user_id, department_id, from_id, note, effective_from FROM (
        SELECT id, user_id, department_id, note, effective_from,
               LAG(department_id) OVER (PARTITION BY user_id ORDER BY effective_from, created_at, id) AS from_id
        FROM department_memberships
        WHERE organization_id = ${organizationId}::uuid AND is_primary
      ) moves
      WHERE from_id IS NOT NULL AND from_id <> department_id
      ORDER BY effective_from DESC
      LIMIT ${HISTORY_LIMIT}
    `;
    return rows.map((row) => ({ id: row.id, userId: row.user_id, fromId: row.from_id, toId: row.department_id, note: row.note, at: row.effective_from }));
  }
}
