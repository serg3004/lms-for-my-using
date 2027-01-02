import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import { getDirectHeadcounts, getSubtreeHeadcounts } from './department-tree-queries.js';

export const departmentSelect = {
  id: true,
  organizationId: true,
  parentId: true,
  departmentTypeId: true,
  name: true,
  code: true,
  description: true,
  address: true,
  timezone: true,
  language: true,
  sortOrder: true,
  status: true,
  directManagerMode: true,
  functionalManagerMode: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { children: true } },
} as const;

export const DEPARTMENT_SORT: Prisma.DepartmentOrderByWithRelationInput[] = [
  { sortOrder: 'asc' },
  { name: 'asc' },
  { id: 'asc' },
];

export type DepartmentRow = Prisma.DepartmentGetPayload<{ select: typeof departmentSelect }>;
type DepartmentWithHeadcounts = DepartmentRow & { directUserCount: number; subtreeUserCount: number };

export function rethrowAsConflictOnDuplicateCode(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new ConflictException('A department with this code already exists in the organization');
  }
  throw error;
}

/**
 * Batches both headcount queries once for the whole given array, never per department --
 * every tree/read response attaches counts through this single entry point so a future edit
 * to one call site can't accidentally reintroduce an N+1.
 */
export async function withHeadcounts(prisma: PrismaService, departments: DepartmentRow[], organizationId: string): Promise<DepartmentWithHeadcounts[]> {
  if (departments.length === 0) return [];
  const ids = departments.map((department) => department.id);
  const [direct, subtree] = await Promise.all([
    getDirectHeadcounts(prisma, ids, organizationId),
    getSubtreeHeadcounts(prisma, ids, organizationId),
  ]);
  return departments.map((department) => ({
    ...department,
    directUserCount: direct.get(department.id) ?? 0,
    subtreeUserCount: subtree.get(department.id) ?? 0,
  }));
}
