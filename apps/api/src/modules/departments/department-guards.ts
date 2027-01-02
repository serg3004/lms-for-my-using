import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { getDepartmentDepth, getSubtreeHeight, isSelfOrDescendant } from './department-tree-queries.js';
import { MAX_DEPARTMENT_DEPTH } from './departments.schemas.js';

type Db = Prisma.TransactionClient;

async function activeParent(tx: Db, organizationId: string, parentId: string) {
  const parent = await tx.department.findFirst({ where: { id: parentId, organizationId }, select: { id: true, status: true } });
  if (!parent) throw new NotFoundException('Parent department not found');
  if (parent.status !== 'active') throw new ConflictException('Archived department cannot be selected as a parent');
}

/** A new department needs an active parent (if any) and must stay within the allowed depth. */
export async function assertParentTakesChild(tx: Db, organizationId: string, parentId: string | null | undefined) {
  let depth = 1;

  if (parentId) {
    await activeParent(tx, organizationId, parentId);
    depth = (await getDepartmentDepth(tx, parentId, organizationId)) + 1;
  }

  if (depth > MAX_DEPARTMENT_DEPTH) {
    throw new BadRequestException(`Department depth cannot exceed ${MAX_DEPARTMENT_DEPTH} levels`);
  }
}

export async function assertTypeExists(tx: Db, organizationId: string, departmentTypeId: string | null | undefined) {
  if (!departmentTypeId) return;
  const type = await tx.departmentType.findFirst({ where: { id: departmentTypeId, organizationId }, select: { id: true } });
  if (!type) throw new NotFoundException('Department type not found');
}

/** A department with active children, people, local managers or learning assignments is not archived. */
export async function assertNothingDependsOn(tx: Db, organizationId: string, id: string) {
  const activeChild = await tx.department.findFirst({
    where: { organizationId, parentId: id, status: 'active' },
    select: { id: true },
  });
  if (activeChild) throw new ConflictException('Cannot archive a department that has active children');

  const [currentMembership, currentManager, activeAssignment] = await Promise.all([
    tx.departmentMembership.findFirst({ where: { organizationId, departmentId: id, effectiveTo: null }, select: { id: true } }),
    tx.departmentManager.findFirst({ where: { organizationId, departmentId: id, effectiveTo: null }, select: { id: true } }),
    tx.assignment.findFirst({ where: { organizationId, departmentId: id, deletedAt: null, status: { not: 'cancelled' } }, select: { id: true } }),
  ]);
  if (currentMembership) throw new ConflictException('Cannot archive a department with current memberships');
  if (currentManager) throw new ConflictException('Cannot archive a department with current local managers');
  if (activeAssignment) throw new ConflictException('Cannot archive a department with active learning assignments');
}

/** Back from the archive only under an active parent, without a cycle and within the allowed depth. */
export async function assertRestorable(tx: Db, organizationId: string, { id, parentId }: { id: string; parentId: string | null }) {
  if (parentId) {
    await activeParent(tx, organizationId, parentId);

    const wouldCycle = await isSelfOrDescendant(tx, id, parentId, organizationId);
    if (wouldCycle) throw new ConflictException('Cannot restore a department whose parent is one of its own descendants');
  }

  const subtreeHeight = await getSubtreeHeight(tx, id, organizationId);
  const selfDepth = parentId ? (await getDepartmentDepth(tx, parentId, organizationId)) + 1 : 1;
  if (selfDepth + subtreeHeight > MAX_DEPARTMENT_DEPTH) {
    throw new BadRequestException(`Restoring would exceed the maximum department depth of ${MAX_DEPARTMENT_DEPTH} levels`);
  }
}
