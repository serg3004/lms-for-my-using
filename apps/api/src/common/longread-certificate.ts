import type { Prisma } from '@prisma/client';

/**
 * Stage 28.11: a certificate belongs to a course or to a longread read on its own. Both are selected together and shown in
 * the same place, so everything that lists certificates keeps one shape.
 */
export const certificateSubjects = { course: { select: { id: true, title: true } }, longread: { select: { id: true, title: true } } } as const;

type Titled = { id: string; title: string };

export function withSubject<T extends { course?: Titled | null; longread?: Titled | null }>(row: T) {
  const { longread, ...rest } = row;
  return { ...rest, course: row.course ?? longread ?? undefined };
}

export function certificateTitle(row: { course?: { title: string } | null; longread?: { title: string } | null }): string {
  return (row.course ?? row.longread)?.title ?? '';
}

/** The certificates an instructor sees: of the courses they teach and of the longreads they write or use there. */
export function taughtCertificates(userId: string, course: Prisma.CourseWhereInput): Prisma.CertificateWhereInput[] {
  return [{ course }, { longread: { deletedAt: null, OR: [{ createdBy: userId }, { coAuthorIds: { has: userId } }, { placements: { some: { deletedAt: null, course } } }] } }];
}

type Holder = { organizationId: string; longreadId: string; userId: string };

/**
 * Issues the certificate of a finished standalone reading. An existing one is renewed only when the reading was started over
 * after it (the certificate ran out, a repeat pass was asked for, the progress was reset); opening it again changes nothing.
 */
export async function issueLongreadCertificate(client: Pick<Prisma.TransactionClient, 'certificate'>, input: Holder & { months: number; resetAt?: number | undefined }, now = new Date()): Promise<void> {
  const { organizationId, longreadId, userId, months, resetAt } = input;
  let validUntil: Date | null = null;
  if (months) {
    validUntil = new Date(now);
    validUntil.setUTCMonth(validUntil.getUTCMonth() + months);
  }
  const existing = await client.certificate.findFirst({ where: { organizationId, longreadId, userId }, select: { id: true, issuedAt: true, revokedAt: true } });
  if (!existing) {
    await client.certificate.createMany({ data: [{ organizationId, longreadId, userId, status: 'issued', issuedAt: now, validUntil }], skipDuplicates: true });
  } else if (resetAt && resetAt > (existing.revokedAt ?? existing.issuedAt).getTime()) {
    await client.certificate.update({ where: { id: existing.id }, data: { status: 'issued', issuedAt: now, validUntil, revokedAt: null, expiryNoticeAt: null, deletedAt: null } });
  }
}

/** Called after every saved step of a reading: only a finished longread read on its own, with certificates on, gets one. */
export async function certifyReading(client: Pick<Prisma.TransactionClient, 'certificate'>, reading: {
  actor: { id: string; organizationId: string }; longreadId: string | null | undefined; completed: boolean;
  certificate?: { months: number } | undefined; state: { resetAt?: number } | null;
}): Promise<void> {
  const { actor, longreadId, completed, certificate, state } = reading;
  if (!longreadId || !completed || !certificate) return;
  await issueLongreadCertificate(client, { organizationId: actor.organizationId, longreadId, userId: actor.id, months: certificate.months, resetAt: state?.resetAt });
}

/**
 * Opens a finished standalone reading for a repeat pass and tells the reader. With `finishedBy` only a pass finished until
 * then is reopened, so a repeat pass that was already made is left alone. Returns whether anything was reopened.
 */
export async function reopenLongread(client: Pick<Prisma.TransactionClient, 'longreadReading' | 'longread' | 'notification'>, holder: Holder, finishedBy?: Date): Promise<boolean> {
  const { organizationId, longreadId, userId } = holder;
  const longread = await client.longread.findFirst({ where: { id: longreadId, organizationId, deletedAt: null }, select: { title: true } });
  if (!longread) return false;
  const reopened = await client.longreadReading.updateMany({
    where: { organizationId, longreadId, userId, status: 'completed', ...(finishedBy ? { completedAt: { lte: finishedBy } } : {}) },
    data: { status: 'in_progress', score: null, completedAt: null, longreadReadingState: { resetAt: Date.now() }, longreadRevisionId: null },
  });
  if (!reopened.count) return false;
  await client.notification.create({ data: { organizationId, userId, type: 'longread_reset', data: { longreadId, longreadTitle: longread.title }, link: `/learn/longreads/${longreadId}` } });
  return true;
}
