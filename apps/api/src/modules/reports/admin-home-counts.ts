import { expectedAssignee } from '../../common/expected-assignee.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { WorkplacesService } from '../workplaces/public.js';

const REMINDER_LIMIT = 200;

type Window = { organizationId: string; now: Date; from: Date; to: Date; sparkFrom: Date };

/** The plain counts and short lists of the home page; everything but the learning rows. */
export async function loadHomeCounts(prisma: PrismaService, workplaces: WorkplacesService, { organizationId, now, from, to, sparkFrom }: Window) {
  const live = { organizationId, deletedAt: null } as const;
  const [usersTotal, usersBefore, userDates, coursesTotal, coursesPublished, draftCourses, certificatesTotal, certDates, invitedUsers, departments, positions, assignmentsTotal, assignmentDates, overdueAssignments, recentUsers, recentCertificates, recentAssignments, outOfZone] = await Promise.all([
    prisma.user.count({ where: live }),
    prisma.user.count({ where: { ...live, createdAt: { lt: sparkFrom } } }),
    prisma.user.findMany({ where: { ...live, createdAt: { gte: sparkFrom } }, select: { createdAt: true } }),
    prisma.course.count({ where: live }),
    prisma.course.count({ where: { ...live, status: 'published' } }),
    prisma.course.count({ where: { ...live, status: 'draft' } }),
    prisma.certificate.count({ where: { ...live, status: 'issued' } }),
    prisma.certificate.findMany({ where: { ...live, status: 'issued', issuedAt: { gte: sparkFrom } }, select: { issuedAt: true } }),
    prisma.user.count({ where: { ...live, status: 'invited' } }),
    prisma.department.count({ where: { organizationId, archivedAt: null } }),
    prisma.position.count({ where: { organizationId, archivedAt: null } }),
    prisma.assignment.count({ where: { ...live, status: { not: 'cancelled' } } }),
    prisma.assignment.findMany({ where: { ...live, status: { not: 'cancelled' }, createdAt: { gte: from, lte: to } }, select: { createdAt: true }, take: 20_000 }),
    prisma.assignment.findMany({ where: { ...live, status: 'assigned', dueAt: { lt: now }, AND: [expectedAssignee] }, select: { id: true }, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: REMINDER_LIMIT }),
    prisma.user.findMany({ where: live, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 6, select: { id: true, firstName: true, lastName: true, email: true, createdAt: true } }),
    prisma.certificate.findMany({ where: { ...live, status: 'issued' }, orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }], take: 6, select: { id: true, issuedAt: true, user: { select: { firstName: true, lastName: true, email: true } }, course: { select: { title: true } }, longread: { select: { title: true } } } }),
    prisma.assignment.findMany({ where: { ...live, status: { not: 'cancelled' } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 6, select: { id: true, createdAt: true, user: { select: { firstName: true, lastName: true, email: true } }, course: { select: { title: true } } } }),
    workplaces.outOfZoneCount(organizationId, 30),
  ]);
  const overdueCount = await prisma.assignment.count({ where: { ...live, status: 'assigned', dueAt: { lt: now }, AND: [expectedAssignee] } });
  return { usersTotal, usersBefore, userDates, coursesTotal, coursesPublished, draftCourses, certificatesTotal, certDates, invitedUsers, departments, positions, assignmentsTotal, assignmentDates, overdueAssignments, recentUsers, recentCertificates, recentAssignments, outOfZone, overdueCount };
}

export type HomeCounts = Awaited<ReturnType<typeof loadHomeCounts>>;
