import { Logger } from '@nestjs/common';

import { letter, loadCustomTexts } from '../../common/custom-texts.js';
import { certificateTitle } from '../../common/longread-certificate.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { PrismaService } from '../../database/prisma.service.js';
import { wantsNotice } from '../notifications/public.js';

const CERTIFICATE_EXPIRING_TYPE = 'certificate_expiring';

const logger = new Logger('CertificateExpiryNotice');

/**
 * Stage 27.7: one notice per certificate when its validity ends within the lead time: an in-app notification (always) and an
 * e-mail (best effort, only when mail is configured). `expiryNoticeAt` is claimed first, so a repeat run or a second worker
 * never sends it twice. Returns how many certificates were announced.
 */
export async function notifyExpiringCertificates(prisma: PrismaService, orgFilter: { organizationId?: string }, now: Date, leadDays: number): Promise<number> {
  const horizon = new Date(now.getTime() + leadDays * 86_400_000);
  const due = await prisma.certificate.findMany({
    where: { ...orgFilter, deletedAt: null, status: 'issued', expiryNoticeAt: null, validUntil: { gt: now, lte: horizon }, OR: [{ course: { deletedAt: null } }, { longread: { deletedAt: null } }], user: { deletedAt: null, status: 'active' } },
    select: { id: true, organizationId: true, courseId: true, longreadId: true, userId: true, validUntil: true, course: { select: { title: true } }, longread: { select: { title: true } }, user: { select: { email: true, firstName: true, locale: true } } },
  });
  let announced = 0;
  for (const certificate of due) {
    const claimed = await prisma.certificate.updateMany({ where: { id: certificate.id, expiryNoticeAt: null }, data: { expiryNoticeAt: now } });
    if (claimed.count !== 1 || !certificate.validUntil) continue;
    announced += 1;
    await announceExpiry(prisma, { ...certificate, validUntil: certificate.validUntil });
  }
  return announced;
}

export type ExpiringCertificate = {
  organizationId: string;
  courseId: string | null;
  longreadId?: string | null;
  userId: string;
  validUntil: Date;
  course?: { title: string } | null;
  longread?: { title: string } | null;
  user: { email: string; firstName: string; locale: string | null };
};

/** The notice itself: an in-app notification (always) and an e-mail (best effort, only when mail is configured). */
export async function announceExpiry(prisma: PrismaService, certificate: ExpiringCertificate): Promise<void> {
  const { courseId, longreadId } = certificate, title = certificateTitle(certificate);
  const path = courseId ? `/learn/courses/${courseId}` : `/learn/longreads/${longreadId}`;
  await prisma.notification.create({
    data: {
      organizationId: certificate.organizationId, userId: certificate.userId, type: CERTIFICATE_EXPIRING_TYPE, link: path,
      data: { ...(courseId ? { courseId } : { longreadId }), courseTitle: title, validUntil: certificate.validUntil.toISOString() },
    },
  });
  if (!isMailConfigured() || !(await wantsNotice(prisma, certificate.organizationId, certificate.userId, 'mail', CERTIFICATE_EXPIRING_TYPE))) return;
  try {
    const values = { firstName: certificate.user.firstName, course: title, date: certificate.validUntil.toISOString().slice(0, 10), link: `${(process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '')}${path}` };
    await sendMail({ to: certificate.user.email, ...letter('mail_certificate_expiring', certificate.user.locale, values, await loadCustomTexts(prisma, certificate.organizationId)) });
  } catch {
    logger.warn('Certificate expiry e-mail was not delivered; the in-app notice is saved');
  }
}
