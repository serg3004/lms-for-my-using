import type { PrismaService } from '../../database/prisma.service.js';

const DAY_MS = 86_400_000;
/** The term of a position course that has none of its own. */
const DEFAULT_DUE_DAYS = 14;

/**
 * Stage 28.8: the required courses of the position a person holds. What the person already has is never assigned
 * twice; nothing is cancelled when the position changes. Returns how many courses were assigned.
 */
export async function applyPositionCourses(prisma: PrismaService, organizationId: string, userId: string, now = new Date()): Promise<number> {
  const membership = await prisma.departmentMembership.findFirst({
    where: { organizationId, userId, effectiveTo: null, positionId: { not: null }, user: { deletedAt: null, status: { not: 'archived' } } },
    orderBy: [{ isPrimary: 'desc' }, { effectiveFrom: 'desc' }],
    select: { positionId: true },
  });
  if (!membership?.positionId) return 0;
  const links = await prisma.positionCourse.findMany({
    where: {
      organizationId, positionId: membership.positionId, status: 'active', requirement: 'REQUIRED',
      position: { status: 'active' }, course: { status: 'published', deletedAt: null },
    },
    select: { courseId: true, dueDays: true },
  });
  if (links.length === 0) return 0;
  const held = await prisma.assignment.findMany({
    where: { organizationId, userId, courseId: { in: links.map((link) => link.courseId) }, deletedAt: null, status: { not: 'cancelled' } },
    select: { courseId: true },
  });
  const have = new Set(held.map((row) => row.courseId));
  const missing = links.filter((link) => !have.has(link.courseId));
  for (const { courseId, dueDays } of missing) {
    await prisma.assignment.create({
      data: { organizationId, courseId, userId, source: 'position', dueAt: new Date(now.getTime() + (dueDays ?? DEFAULT_DUE_DAYS) * DAY_MS) },
    });
  }
  return missing.length;
}
