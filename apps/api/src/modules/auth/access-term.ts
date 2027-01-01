import type { PrismaService } from '../../database/prisma.service.js';

/**
 * Plan 28.17 (V9 037): access given for a term, the way a support specialist is let in for one request. Such a person
 * signs in with a second factor, and every session of theirs ends when the term does.
 */
export async function accessTerm(prisma: PrismaService, person: { id: string; organizationId: string }): Promise<Date | null> {
  const record = await prisma.user.findFirst({ where: { id: person.id, organizationId: person.organizationId }, select: { accessUntil: true } });
  return record?.accessUntil instanceof Date ? record.accessUntil : null;
}

type Doors = { qr?: { hours: number }; badge?: { idleMinutes: number } };

/** How long a new session may live: by how the person came in and by the term of their access. Null when the term is over. */
export async function sessionLimits(prisma: PrismaService, person: { id: string; organizationId: string }, { qr, badge }: Doors, longest: { refreshMs: number; badgeHours: number }) {
  const term = await accessTerm(prisma, person);
  const now = Date.now();
  if (term && term.getTime() <= now) return null;
  const earlier = (...dates: (Date | null)[]) => dates.reduce((first, date) => (date && (!first || date < first) ? date : first), null as Date | null);
  const usual = new Date(now + (badge ? badge.idleMinutes * 60_000 : qr ? qr.hours * 3_600_000 : longest.refreshMs));
  const hard = earlier(term, qr ? usual : null, badge ? new Date(now + longest.badgeHours * 3_600_000) : null);
  return { refreshExpiresAt: earlier(usual, term)!, extra: { ...(qr ? { viaQr: true } : {}), ...(badge ? { viaBadge: true } : {}), ...(hard ? { maxExpiresAt: hard } : {}) } };
}
