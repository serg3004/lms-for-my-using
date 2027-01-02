import { reopenLongread } from '../../common/longread-certificate.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { notifyExpiringCertificates } from './certificate-expiry-notice.js';

type Due = { id: string; organizationId: string; courseId: string | null; longreadId: string | null; userId: string; status: string; validUntil: Date | null; issuedAt: Date };
type Window = { now: Date; leadDays: number };

const afterDays = (now: Date, days: number) => new Date(now.getTime() + days * 86_400_000);

/** One repeat assignment of the course for this certificate, unless an open one exists. True when it was created. */
async function reassignCourse(prisma: PrismaService, certificate: Due & { courseId: string }, { now, leadDays }: Window) {
  const open = await prisma.assignment.findFirst({
    where: { organizationId: certificate.organizationId, courseId: certificate.courseId, userId: certificate.userId, source: 'recert', deletedAt: null, status: 'assigned', createdAt: { gte: certificate.issuedAt } },
    select: { id: true },
  });
  if (certificate.status === 'expired') {
    await prisma.progress.updateMany({
      where: { organizationId: certificate.organizationId, courseId: certificate.courseId, userId: certificate.userId, deletedAt: null, status: 'completed' },
      data: { status: 'in_progress', completedAt: null },
    });
  }
  if (open) return false;
  const stillValid = certificate.validUntil && certificate.validUntil > now;
  await prisma.assignment.create({
    data: {
      organizationId: certificate.organizationId, courseId: certificate.courseId, userId: certificate.userId, source: 'recert',
      dueAt: stillValid ? certificate.validUntil : afterDays(now, leadDays),
    },
  });
  return true;
}

/** True when the certificate led to a new repeat: a longread opened again, or a course assigned again. */
async function repeat(prisma: PrismaService, certificate: Due, window: Window) {
  // A longread is opened again ahead of the end, like the repeat assignment of a course: once for each certificate.
  if (certificate.longreadId) return reopenLongread(prisma, { ...certificate, longreadId: certificate.longreadId }, certificate.issuedAt);
  if (!certificate.courseId) return false;
  return reassignCourse(prisma, { ...certificate, courseId: certificate.courseId }, window);
}

/**
 * Stage 27.6: marks the certificates whose validity ran out as expired and, for every certificate that is expired or
 * runs out within `leadDays`, opens one assignment of the course with source `recert` (due when the certificate ends,
 * or in `leadDays` if it already ended). A learner whose certificate expired starts the course over: lesson progress
 * is reset, so the repeat pass is real. Safe to run again: an open `recert` assignment is never doubled.
 */
export async function sweepCertificateExpiry(prisma: PrismaService, organizationId: string | null, window: Window) {
  const { now, leadDays } = window;
  const orgFilter = organizationId ? { organizationId } : {};
  const expired = await prisma.certificate.updateMany({
    where: { ...orgFilter, status: 'issued', deletedAt: null, validUntil: { not: null, lte: now } },
    data: { status: 'expired' },
  });
  const due = await prisma.certificate.findMany({
    where: { ...orgFilter, deletedAt: null, validUntil: { not: null, lte: afterDays(now, leadDays) }, status: { in: ['issued', 'expired'] }, OR: [{ course: { deletedAt: null } }, { longread: { deletedAt: null } }] },
    select: { id: true, organizationId: true, courseId: true, longreadId: true, userId: true, status: true, validUntil: true, issuedAt: true },
  });
  let assignments = 0;
  for (const certificate of due) {
    if (await repeat(prisma, certificate, window)) assignments += 1;
  }
  const notified = await notifyExpiringCertificates(prisma, orgFilter, now, leadDays);
  return { expired: expired.count, assignments, notified };
}
