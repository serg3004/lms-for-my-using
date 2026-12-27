import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';

@Injectable()
export class GroupRemovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** Takes the group out of every list; the slug is freed so a group with the same name can be made again. */
  async removeGroup(groupId: string, organizationId: string, actorId: string | null = null) {
    const group = await this.prisma.group.findFirst({ where: { id: groupId, organizationId, deletedAt: null }, select: { id: true, name: true, slug: true } });
    if (!group) {
      throw new NotFoundException('Group not found');
    }
    const removedAt = new Date();
    await this.prisma.group.update({ where: { id: groupId, organizationId }, data: { deletedAt: removedAt, slug: `${group.slug}--removed-${removedAt.getTime()}` } });
    await this.auditLog.record({ organizationId, actorId, action: 'group.deleted', targetType: 'group', targetId: groupId, summary: `Deleted group ${group.name}` });
    return { id: groupId };
  }
}
