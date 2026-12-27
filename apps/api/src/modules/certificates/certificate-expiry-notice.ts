import { Logger } from '@nestjs/common';

import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { PrismaService } from '../../database/prisma.service.js';
import { wantsNotice } from '../notifications/public.js';

const CERTIFICATE_EXPIRING_TYPE = 'certificate_expiring';

type MessageLocale = 'ru' | 'en' | 'kk' | 'zh';

function resolveMessageLocale(locale: string | null | undefined): MessageLocale {
  const code = (locale ?? '').toLowerCase().slice(0, 2);
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
}

const logger = new Logger('CertificateExpiryNotice');

const texts: Record<MessageLocale, { subject: string; body: (p: { firstName: string; course: string; date: string; link: string }) => string }> = {
  ru: {
    subject: 'Срок сертификата заканчивается',
    body: ({ firstName, course, date, link }) => `Здравствуйте, ${firstName}!\n\nСертификат по курсу «${course}» действует до ${date}. Чтобы он не истёк, пройдите курс заново до этой даты:\n${link}`,
  },
  en: {
    subject: 'Your certificate is about to expire',
    body: ({ firstName, course, date, link }) => `Hello, ${firstName}!\n\nYour certificate for the course "${course}" is valid until ${date}. To keep it, take the course again before that date:\n${link}`,
  },
  kk: {
    subject: 'Сертификаттың мерзімі аяқталуға жақын',
    body: ({ firstName, course, date, link }) => `Сәлеметсіз бе, ${firstName}!\n\n«${course}» курсы бойынша сертификат ${date} дейін жарамды. Мерзімі өтпеу үшін курсты осы күнге дейін қайта өтіңіз:\n${link}`,
  },
  zh: {
    subject: '证书即将到期',
    body: ({ firstName, course, date, link }) => `${firstName}，您好！\n\n课程“${course}”的证书有效期至 ${date}。为避免过期，请在该日期前重新学习课程：\n${link}`,
  },
};

/**
 * Stage 27.7: one notice per certificate when its validity ends within the lead time: an in-app notification (always) and an
 * e-mail (best effort, only when mail is configured). `expiryNoticeAt` is claimed first, so a repeat run or a second worker
 * never sends it twice. Returns how many certificates were announced.
 */
export async function notifyExpiringCertificates(prisma: PrismaService, orgFilter: { organizationId?: string }, now: Date, leadDays: number): Promise<number> {
  const horizon = new Date(now.getTime() + leadDays * 86_400_000);
  const due = await prisma.certificate.findMany({
    where: { ...orgFilter, deletedAt: null, status: 'issued', expiryNoticeAt: null, validUntil: { gt: now, lte: horizon }, course: { deletedAt: null }, user: { deletedAt: null, status: 'active' } },
    select: { id: true, organizationId: true, courseId: true, userId: true, validUntil: true, course: { select: { title: true } }, user: { select: { email: true, firstName: true, locale: true } } },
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
  courseId: string;
  userId: string;
  validUntil: Date;
  course: { title: string };
  user: { email: string; firstName: string; locale: string | null };
};

/** The notice itself: an in-app notification (always) and an e-mail (best effort, only when mail is configured). */
export async function announceExpiry(prisma: PrismaService, certificate: ExpiringCertificate): Promise<void> {
  const path = `/learn/courses/${certificate.courseId}`;
  await prisma.notification.create({
    data: {
      organizationId: certificate.organizationId, userId: certificate.userId, type: CERTIFICATE_EXPIRING_TYPE, link: path,
      data: { courseId: certificate.courseId, courseTitle: certificate.course.title, validUntil: certificate.validUntil.toISOString() },
    },
  });
  if (!isMailConfigured() || !(await wantsNotice(prisma, certificate.organizationId, certificate.userId, 'mail', CERTIFICATE_EXPIRING_TYPE))) return;
  const text = texts[resolveMessageLocale(certificate.user.locale)];
  try {
    await sendMail({
      to: certificate.user.email, subject: text.subject,
      text: text.body({ firstName: certificate.user.firstName, course: certificate.course.title, date: certificate.validUntil.toISOString().slice(0, 10), link: `${(process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '')}${path}` }),
    });
  } catch {
    logger.warn('Certificate expiry e-mail was not delivered; the in-app notice is saved');
  }
}
