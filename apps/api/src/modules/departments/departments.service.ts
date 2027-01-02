import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { orgDepartmentTreeQueryDuration, orgReparentConflicts } from '../../common/observability/metrics.js';
import { logOrgDiagnostic, observeOrgDuration, orgFailureReason } from '../../common/observability/org-observability.js';
import { assertNothingDependsOn, assertParentTakesChild, assertRestorable, assertTypeExists } from './department-guards.js';
import { DEPARTMENT_SORT, departmentSelect, rethrowAsConflictOnDuplicateCode, withHeadcounts } from './department-read.js';
import { getAncestorIdChain, getDepartmentDepth, getSubtreeHeight, isSelfOrDescendant } from './department-tree-queries.js';
import {
  newOperationId,
  recordOrgStructureEvent,
  runSerializableWithRetry,
} from './org-structure-event.js';
import {
  CreateDepartmentInput,
  ListDepartmentsQuery,
  MAX_DEPARTMENT_DEPTH,
  MoveDepartmentInput,
  UpdateDepartmentInput,
} from './departments.schemas.js';

@Injectable()
export class DepartmentsService {
  private readonly logger = new Logger(DepartmentsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listDepartments(organizationId: string, query: ListDepartmentsQuery) {
    const { page, pageSize, search, departmentTypeId, status } = query;
    const skip = (page - 1) * pageSize;
    const where: Prisma.DepartmentWhereInput = {
      organizationId,
      ...(status ? { status } : {}),
      ...(departmentTypeId ? { departmentTypeId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rawItems, total] = await Promise.all([
      this.prisma.department.findMany({ where, orderBy: DEPARTMENT_SORT, skip, take: pageSize, select: departmentSelect }),
      this.prisma.department.count({ where }),
    ]);
    const items = await withHeadcounts(this.prisma, rawItems, organizationId);

    return { items, page, pageSize, total };
  }

  /** Roots only — callers load children lazily via getChildren. */
  async getTree(organizationId: string, status?: 'active' | 'archived') {
    return observeOrgDuration(orgDepartmentTreeQueryDuration, { operation: 'roots' }, async () => {
      const roots = await this.prisma.department.findMany({
        where: { organizationId, parentId: null, status: status ?? 'active' },
        orderBy: DEPARTMENT_SORT,
        select: departmentSelect,
      });
      return withHeadcounts(this.prisma, roots, organizationId);
    });
  }

  async getDepartment(id: string, organizationId: string) {
    const department = await this.prisma.department.findFirst({ where: { id, organizationId }, select: departmentSelect });
    if (!department) throw new NotFoundException('Department not found');
    const [withCounts] = await withHeadcounts(this.prisma, [department], organizationId);
    return withCounts!;
  }

  async getChildren(id: string, organizationId: string, status?: 'active' | 'archived') {
    return observeOrgDuration(orgDepartmentTreeQueryDuration, { operation: 'children' }, async () => {
      await this.ensureDepartmentExists(id, organizationId);
      const children = await this.prisma.department.findMany({
        where: { organizationId, parentId: id, status: status ?? 'active' },
        orderBy: DEPARTMENT_SORT,
        select: departmentSelect,
      });
      return withHeadcounts(this.prisma, children, organizationId);
    });
  }

  async getPath(id: string, organizationId: string) {
    return observeOrgDuration(orgDepartmentTreeQueryDuration, { operation: 'path' }, async () => {
      await this.ensureDepartmentExists(id, organizationId);
      const ids = await getAncestorIdChain(this.prisma, id, organizationId);
      const rawRows = await this.prisma.department.findMany({ where: { id: { in: ids }, organizationId }, select: departmentSelect });
      const rows = await withHeadcounts(this.prisma, rawRows, organizationId);
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((ancestorId) => byId.get(ancestorId)).filter((row): row is NonNullable<typeof row> => Boolean(row));
    });
  }

  async createDepartment(input: CreateDepartmentInput, actorId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const organizationId = input.organizationId;
      await assertParentTakesChild(tx, organizationId, input.parentId);

      await assertTypeExists(tx, organizationId, input.departmentTypeId);

      const created = await tx.department
        .create({
          data: {
            organizationId,
            parentId: input.parentId ?? null,
            departmentTypeId: input.departmentTypeId ?? null,
            name: input.name,
            code: input.code ?? null,
            description: input.description ?? null,
            address: input.address ?? null,
            timezone: input.timezone ?? null,
            language: input.language ?? null,
            sortOrder: input.sortOrder,
            directManagerMode: input.directManagerMode,
            functionalManagerMode: input.functionalManagerMode,
          },
          select: departmentSelect,
        })
        .catch(rethrowAsConflictOnDuplicateCode);

      await recordOrgStructureEvent(tx, {
        organizationId,
        actorId,
        entityType: 'department',
        entityId: created.id,
        eventType: 'department.created',
        operationId: newOperationId(),
        metadata: { name: created.name, parentId: created.parentId, departmentTypeId: created.departmentTypeId },
      });

      return created;
    });
  }

  async updateDepartment(id: string, organizationId: string, input: UpdateDepartmentInput, actorId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.department.findFirst({ where: { id, organizationId }, select: { id: true } });
      if (!existing) throw new NotFoundException('Department not found');

      await assertTypeExists(tx, organizationId, input.departmentTypeId);

      const updated = await tx.department
        .update({
          where: { id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.departmentTypeId !== undefined ? { departmentTypeId: input.departmentTypeId } : {}),
            ...(input.code !== undefined ? { code: input.code } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.address !== undefined ? { address: input.address } : {}),
            ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
            ...(input.language !== undefined ? { language: input.language } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          },
          select: departmentSelect,
        })
        .catch(rethrowAsConflictOnDuplicateCode);

      await recordOrgStructureEvent(tx, {
        organizationId,
        actorId,
        entityType: 'department',
        entityId: id,
        eventType: 'department.updated',
        operationId: newOperationId(),
        metadata: { fields: Object.keys(input) },
      });

      return updated;
    });
  }

  /**
   * Reparent under Serializable isolation with bounded retry (plan invariants #18/#19):
   * two concurrent moves that would together form a cycle (A under B, B under A) must
   * never both commit. Every guard below reads state inside this transaction, so a
   * losing concurrent writer either serialization-fails (retried) or observes the
   * winner's committed change and is rejected by the cycle/depth checks.
   */
  async moveDepartment(id: string, organizationId: string, input: MoveDepartmentInput, actorId: string | null) {
    try {
      return await runSerializableWithRetry(this.prisma, async (tx) => {
      const target = await tx.department.findFirst({ where: { id, organizationId }, select: { id: true, parentId: true } });
      if (!target) throw new NotFoundException('Department not found');

      const newParentId = input.parentId;

      if (newParentId !== null) {
        if (newParentId === id) throw new BadRequestException('A department cannot become its own parent');

        const parent = await tx.department.findFirst({ where: { id: newParentId, organizationId }, select: { id: true, status: true } });
        if (!parent) throw new NotFoundException('Target parent department not found');
        if (parent.status !== 'active') throw new ConflictException('Archived department cannot be selected as a parent');

        const wouldCycle = await isSelfOrDescendant(tx, id, newParentId, organizationId);
        if (wouldCycle) throw new ConflictException('Cannot move a department under one of its own descendants');
      }

      const subtreeHeight = await getSubtreeHeight(tx, id, organizationId);
      const newSelfDepth = newParentId ? (await getDepartmentDepth(tx, newParentId, organizationId)) + 1 : 1;
      if (newSelfDepth + subtreeHeight > MAX_DEPARTMENT_DEPTH) {
        throw new BadRequestException(`Move would exceed the maximum department depth of ${MAX_DEPARTMENT_DEPTH} levels`);
      }

      const previousParentId = target.parentId;
      const updated = await tx.department.update({ where: { id }, data: { parentId: newParentId }, select: departmentSelect });

      await recordOrgStructureEvent(tx, {
        organizationId,
        actorId,
        entityType: 'department',
        entityId: id,
        eventType: 'department.moved',
        operationId: newOperationId(),
        metadata: { fromParentId: previousParentId, toParentId: newParentId },
      });

      return updated;
      });
    } catch (error) {
      const reason = orgFailureReason(error);
      orgReparentConflicts.inc({ reason });
      logOrgDiagnostic(this.logger, 'org_reparent_failed', reason);
      throw error;
    }
  }

  async archiveDepartment(id: string, organizationId: string, actorId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const department = await tx.department.findFirst({ where: { id, organizationId }, select: { id: true, status: true } });
      if (!department) throw new NotFoundException('Department not found');
      if (department.status === 'archived') throw new ConflictException('Department is already archived');

      await assertNothingDependsOn(tx, organizationId, id);

      const updated = await tx.department.update({
        where: { id },
        data: { status: 'archived', archivedAt: new Date() },
        select: departmentSelect,
      });

      await recordOrgStructureEvent(tx, {
        organizationId,
        actorId,
        entityType: 'department',
        entityId: id,
        eventType: 'department.archived',
        operationId: newOperationId(),
      });

      return updated;
    });
  }

  async restoreDepartment(id: string, organizationId: string, actorId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const department = await tx.department.findFirst({
        where: { id, organizationId },
        select: { id: true, status: true, parentId: true },
      });
      if (!department) throw new NotFoundException('Department not found');
      if (department.status !== 'archived') throw new ConflictException('Department is not archived');

      await assertRestorable(tx, organizationId, { id, parentId: department.parentId });

      const updated = await tx.department
        .update({ where: { id }, data: { status: 'active', archivedAt: null }, select: departmentSelect })
        .catch(rethrowAsConflictOnDuplicateCode);

      await recordOrgStructureEvent(tx, {
        organizationId,
        actorId,
        entityType: 'department',
        entityId: id,
        eventType: 'department.restored',
        operationId: newOperationId(),
      });

      return updated;
    });
  }

  private async ensureDepartmentExists(id: string, organizationId: string) {
    const department = await this.prisma.department.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!department) throw new NotFoundException('Department not found');
  }
}
