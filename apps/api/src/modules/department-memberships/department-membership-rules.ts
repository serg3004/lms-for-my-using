import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type TransactionClient = Prisma.TransactionClient;

export const membershipSelect = {
  id: true,
  organizationId: true,
  departmentId: true,
  userId: true,
  positionId: true,
  isPrimary: true,
  effectiveFrom: true,
  effectiveTo: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const positionSummarySelect = { id: true, code: true, title: true, status: true } as const;

/** Distinguishes which partial unique index a P2002 hit, per the plan's two membership invariants. */
export function rethrowMembershipConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target ?? '');
    if (target.includes('current_primary')) {
      throw new ConflictException('User already has a current primary department membership');
    }
    throw new ConflictException('User already has a current membership in this department');
  }
  throw error;
}

export async function ensureAssignable(client: TransactionClient, organizationId: string, departmentId: string, userId: string) {
  const [department, user] = await Promise.all([
    client.department.findFirst({ where: { id: departmentId, organizationId }, select: { id: true, status: true } }),
    client.user.findFirst({ where: { id: userId, organizationId }, select: { id: true, status: true } }),
  ]);
  if (!department) throw new NotFoundException('Department not found');
  if (department.status !== 'active') throw new ConflictException('Cannot assign to an archived department');
  if (!user) throw new NotFoundException('User not found');
  if (user.status !== 'active') throw new ConflictException('Cannot assign an inactive user to a department');
}

/** Plan invariant: an archived Position remains valid in history but cannot be assigned to a new current relation. */
export async function ensurePositionAssignable(client: TransactionClient, organizationId: string, positionId: string | undefined) {
  if (!positionId) return;
  const position = await client.position.findFirst({ where: { id: positionId, organizationId }, select: { id: true, status: true } });
  if (!position) throw new NotFoundException('Position not found');
  if (position.status !== 'active') throw new ConflictException('Cannot assign an archived position');
}

/** Everyone in a bulk transfer must exist and be active; returns each once. */
export async function activeUserIds(client: TransactionClient, organizationId: string, userIds: string[]) {
  const uniqueUserIds = [...new Set(userIds)];
  const users = await client.user.findMany({ where: { id: { in: uniqueUserIds }, organizationId }, select: { id: true, status: true } });
  if (users.length !== uniqueUserIds.length) throw new NotFoundException('One or more users not found');
  const inactiveUser = users.find((user) => user.status !== 'active');
  if (inactiveUser) throw new ConflictException('Cannot assign an inactive user to a department');
  return uniqueUserIds;
}
