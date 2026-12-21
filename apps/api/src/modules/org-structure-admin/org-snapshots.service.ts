import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { diffOrgTree } from './org-snapshots.diff.js';
import type { SnapshotDepartment } from './org-snapshots.diff.js';

export const createSnapshotSchema = z.object({ name: z.string().trim().min(1).max(120) });
const MAX_ORG_SNAPSHOTS = 30;

const treeSchema = z.array(z.object({ id: z.string(), name: z.string(), parentId: z.string().nullable() }));

@Injectable()
export class OrgSnapshotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  list(organizationId: string) {
    return this.prisma.orgStructureSnapshot.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: MAX_ORG_SNAPSHOTS,
      select: { id: true, name: true, createdAt: true },
    });
  }

  async create(organizationId: string, actorId: string, name: string) {
    const count = await this.prisma.orgStructureSnapshot.count({ where: { organizationId } });
    if (count >= MAX_ORG_SNAPSHOTS) {
      throw new ConflictException(`At most ${MAX_ORG_SNAPSHOTS} structure snapshots are kept; delete an old one first`);
    }
    const created = await this.prisma.orgStructureSnapshot.create({
      data: { organizationId, name, createdById: actorId, tree: await this.currentTree(organizationId) },
      select: { id: true, name: true, createdAt: true },
    });
    await this.auditLog.record({ organizationId, actorId, action: 'org_snapshot.created', targetType: 'org_snapshot', targetId: created.id, summary: `Structure snapshot saved: ${name}` });
    return created;
  }

  /** The saved tree and what changed in the live structure since it was saved. */
  async get(organizationId: string, id: string) {
    const snapshot = await this.prisma.orgStructureSnapshot.findFirst({ where: { id, organizationId } });
    if (!snapshot) throw new NotFoundException('Snapshot not found');
    const tree = treeSchema.parse(snapshot.tree);
    return {
      id: snapshot.id,
      name: snapshot.name,
      createdAt: snapshot.createdAt,
      tree,
      changes: diffOrgTree(tree, await this.currentTree(organizationId)),
    };
  }

  async remove(organizationId: string, id: string, actorId: string | null = null) {
    const result = await this.prisma.orgStructureSnapshot.deleteMany({ where: { id, organizationId } });
    if (result.count === 0) throw new NotFoundException('Snapshot not found');
    await this.auditLog.record({ organizationId, actorId, action: 'org_snapshot.deleted', targetType: 'org_snapshot', targetId: id, summary: 'Structure snapshot deleted' });
    return { deleted: true };
  }

  private async currentTree(organizationId: string): Promise<SnapshotDepartment[]> {
    const departments = await this.prisma.department.findMany({
      where: { organizationId, archivedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, parentId: true },
    });
    return departments;
  }
}
