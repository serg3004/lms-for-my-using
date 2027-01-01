import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import type { AnalyticsRow } from './checklist-selects.js';

export type Thresholds = { high: number; low: number | null };
export type Range = { gte: Date; lte: Date };

const employeeSelect = (organizationId: string) => ({
  id: true, firstName: true, lastName: true, email: true,
  departmentMemberships: {
    where: { organizationId, isPrimary: true, effectiveTo: null },
    select: { department: { select: {
      id: true, name: true,
      managers: {
        where: { organizationId, type: { in: ['DIRECT', 'FUNCTIONAL'] }, isPrimary: true, effectiveTo: null, user: { organizationId, deletedAt: null } },
        select: { user: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: [{ type: 'asc' }, { id: 'asc' }],
        take: 2,
      },
    } } },
    take: 1,
  },
}) satisfies Prisma.UserSelect;

export type ScopedEmployee = Prisma.UserGetPayload<{ select: ReturnType<typeof employeeSelect> }>;

export function findScopedEmployees(prisma: PrismaService, organizationId: string, where: Prisma.UserWhereInput): Promise<ScopedEmployee[]> {
  return prisma.user.findMany({
    where: { organizationId, deletedAt: null, ...where },
    select: employeeSelect(organizationId),
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
}

/** PR 397: sheets with their own thresholds colour their results by those. */
export async function findSheetThresholds(prisma: PrismaService, organizationId: string): Promise<Map<string, Thresholds>> {
  const rows = await prisma.checklist.findMany({
    where: { organizationId, highThresholdOverride: { not: null }, lowThresholdOverride: { not: null } },
    select: { id: true, highThresholdOverride: true, lowThresholdOverride: true },
  });
  return new Map(rows.map((row) => [row.id, { high: row.highThresholdOverride!, low: row.lowThresholdOverride! }] as const));
}

const analyticsInstanceSelect = { userId: true, checklistId: true, status: true, percentage: true, passed: true, scored: true } as const;

/**
 * Sessions of a period together with the results the employee finished on their own (PR 380: free access, or assigned
 * without an observation session); those are dated by completion and flagged `self` so "sessions" stay sessions.
 */
export async function findSessionRows(
  prisma: PrismaService,
  filter: { organizationId: string; userIds: string[]; checklistId?: string },
  range: Range,
): Promise<AnalyticsRow[]> {
  const { organizationId, userIds, checklistId } = filter;
  const sheet = checklistId ? { checklistId } : {};
  const [sessions, selfDone] = await Promise.all([
    prisma.checklistSession.findMany({
      where: { organizationId, deletedAt: null, scheduledAt: range, instance: { deletedAt: null, userId: { in: userIds }, ...sheet } },
      select: { status: true, scheduledAt: true, instance: { select: analyticsInstanceSelect } },
    }),
    prisma.checklistInstance.findMany({
      where: { organizationId, deletedAt: null, session: { is: null }, status: 'completed', completedAt: range, userId: { in: userIds }, ...sheet },
      select: { ...analyticsInstanceSelect, completedAt: true },
    }),
  ]);
  return [
    ...sessions.map((session) => ({ ...session, self: false })),
    ...selfDone.map(({ completedAt, ...instance }) => ({ status: 'completed', scheduledAt: completedAt, self: true, instance })),
  ];
}
