import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';

/** The people whose primary membership is in the department (or its subtree); 404 for a department of another organization. */
export async function departmentPopulation(prisma: PrismaService, organizationId: string,
  { departmentId, includeDescendants }: { departmentId: string; includeDescendants: boolean }): Promise<Prisma.UserWhereInput> {
  const department = await prisma.department.findFirst({ where: { id: departmentId, organizationId }, select: { id: true } });
  if (!department) throw new NotFoundException('Department not found');
  const departmentIds = includeDescendants ? await getSubtreeDepartmentIds(prisma, [departmentId], organizationId) : [departmentId];
  return { departmentMemberships: { some: { organizationId, departmentId: { in: departmentIds }, isPrimary: true, effectiveTo: null } } };
}
