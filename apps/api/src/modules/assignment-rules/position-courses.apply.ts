import type { PrismaService } from '../../database/prisma.service.js';

const DAY_MS = 86_400_000;
/** The term of a position course that has none of its own. */
const DEFAULT_DUE_DAYS = 14;

/**
 * Stage 28.9: the courses an earlier position brought and the person has not finished are cancelled. A course of the
 * position held now, or one an auto-assignment rule gives this person, stays.
 */
export async function cancelOtherPositionCourses(prisma: PrismaService, organizationId: string, userId: string, positionId: string | null): Promise<number> {
  const earlier = await prisma.assignment.findMany({
    where: { organizationId, userId, source: 'position', status: 'assigned', deletedAt: null },
    select: { id: true, courseId: true },
  });
  if (earlier.length === 0) return 0;
  const courseIds = earlier.map((row) => row.courseId);
  const [linked, byRule, finished] = await Promise.all([
    positionId ? prisma.positionCourse.findMany({ where: { organizationId, positionId, status: 'active', courseId: { in: courseIds } }, select: { courseId: true } }) : [],
    prisma.assignmentRuleGrant.findMany({ where: { userId, courseId: { in: courseIds }, rule: { organizationId, enabled: true } }, select: { courseId: true } }),
    prisma.progress.findMany({ where: { organizationId, userId, courseId: { in: courseIds }, lessonId: null, status: 'completed', deletedAt: null }, select: { courseId: true } }),
  ]);
  const keep = new Set([...linked, ...byRule, ...finished].map((row) => row.courseId));
  const stale = earlier.filter((row) => !keep.has(row.courseId));
  if (stale.length === 0) return 0;
  await prisma.assignment.updateMany({ where: { organizationId, id: { in: stale.map((row) => row.id) } }, data: { status: 'cancelled' } });
  return stale.length;
}

/**
 * Stage 28.8: the required courses of the position a person holds. What the person already has is never assigned
 * twice; the unfinished courses of an earlier position are cancelled (stage 28.9). Returns how many were assigned.
 */
export async function applyPositionCourses(prisma: PrismaService, organizationId: string, userId: string, now = new Date()): Promise<number> {
  const membership = await prisma.departmentMembership.findFirst({
    where: { organizationId, userId, effectiveTo: null, positionId: { not: null }, user: { deletedAt: null, status: { not: 'archived' } } },
    orderBy: [{ isPrimary: 'desc' }, { effectiveFrom: 'desc' }],
    select: { positionId: true },
  });
  if (!membership?.positionId) return 0;
  await cancelOtherPositionCourses(prisma, organizationId, userId, membership.positionId);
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
