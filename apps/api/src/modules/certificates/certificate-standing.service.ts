import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

import { currentTime } from '../../common/clock.js';
import { certificateSubjects, reopenLongread, taughtCertificates, withSubject } from '../../common/longread-certificate.js';
import { paginationQuerySchema } from '../../common/pagination.schema.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { UserRole } from '../auth/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { isInstructorCourseScoped } from '../course-access/public.js';
import { announceExpiry } from './certificate-expiry-notice.js';
import { certificateVerificationCode } from './certificate-pdf.js';
import { CertificatesService } from './certificates.service.js';

const DAY_MS = 86_400_000;
const SOON_DAYS = 30;
const REASSIGN_DAYS = 14;
const REMINDER_PAUSE_MS = DAY_MS;

export const certificateListQuerySchema = paginationQuerySchema.extend({
  standing: z.enum(['valid', 'soon', 'expired']).optional(),
  q: z.string().trim().max(120).optional(),
  /** Stage 28.5: the results page. The instructor gets the certificates of the courses they teach, the mentor all of them. */
  view: z.enum(['staff']).optional(),
});

export type CertificateListQuery = z.infer<typeof certificateListQuerySchema>;
type Standing = 'valid' | 'soon' | 'expired';

const select = {
  id: true, organizationId: true, courseId: true, longreadId: true, userId: true, assessmentAttemptId: true, status: true, issuedAt: true, validUntil: true,
  revokedAt: true, createdAt: true, updatedAt: true,
  organization: { select: { id: true, name: true } },
  ...certificateSubjects,
  user: { select: { id: true, email: true, firstName: true, lastName: true } },
} as const;

/** What a certificate is worth at `now`. A revoked one is none of these three. «Valid» holds the unlimited ones. */
function standingWhere(standing: Standing, now: Date) {
  const horizon = new Date(now.getTime() + SOON_DAYS * DAY_MS);
  if (standing === 'soon') return { status: 'issued' as const, validUntil: { gt: now, lte: horizon } };
  if (standing === 'expired') return { OR: [{ status: 'expired' as const }, { status: 'issued' as const, validUntil: { not: null, lte: now } }] };
  return { status: 'issued' as const, OR: [{ validUntil: null }, { validUntil: { gt: horizon } }] };
}

/**
 * Plan 28.3, screen «Сертификаты»: the list with a search, the three tabs «Действуют / Скоро истекают / Истекли» and their counts,
 * the reminder for everyone whose certificate ends, and «Назначить повторно» for one certificate.
 */
/** Whose certificates a person who is neither administrator nor manager gets. */
function ownOrStaff(actor: TeamScopeActor, query: CertificateListQuery) {
  const staff = query.view === 'staff' && actor.roles.some((role: UserRole) => role === 'instructor' || role === 'mentor');
  if (!staff) return { userId: actor.id };
  return isInstructorCourseScoped(actor) ? { AND: [{ OR: taughtCertificates(actor.id, { instructors: { some: { instructorId: actor.id, organizationId: actor.organizationId, deletedAt: null } } }) }] } : {};
}

@Injectable()
export class CertificateStandingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly certificates: CertificatesService,
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async list(actor: TeamScopeActor, query: CertificateListQuery) {
    const now = currentTime();
    const wide = actor.roles.some((role: UserRole) => role === 'admin' || role === 'manager');
    const base = { organizationId: actor.organizationId, ...(!wide ? ownOrStaff(actor, query) : {}), ...this.teamScope.userOwnedResource(actor), deletedAt: null };
    const text = query.q?.toLowerCase();
    const search = text ? { OR: [
      { user: { firstName: { contains: text, mode: 'insensitive' as const } } },
      { user: { lastName: { contains: text, mode: 'insensitive' as const } } },
      { user: { email: { contains: text, mode: 'insensitive' as const } } },
      { course: { title: { contains: text, mode: 'insensitive' as const } } },
      { longread: { title: { contains: text, mode: 'insensitive' as const } } },
    ] } : {};
    const where = { AND: [base, search, query.standing ? standingWhere(query.standing, now) : {}] };
    const [items, total, all, valid, soon, expired] = await Promise.all([
      this.prisma.certificate.findMany({ where, orderBy: [{ validUntil: { sort: 'asc', nulls: 'last' } }, { issuedAt: 'asc' }, { user: { firstName: 'asc' } }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, select }),
      this.prisma.certificate.count({ where }),
      this.prisma.certificate.count({ where: base }),
      ...(['valid', 'soon', 'expired'] as const).map((standing) => this.prisma.certificate.count({ where: { AND: [base, standingWhere(standing, now)] } })),
    ]);
    return { items: items.map((item) => ({ ...withSubject(item), verificationCode: certificateVerificationCode(item.id) })), page: query.page, pageSize: query.pageSize, total, counts: { all, valid, soon, expired } };
  }

  /** Reminds everyone whose certificate ends within 30 days or has ended. A person who got the same reminder in the last day is skipped. */
  async remindAll(organizationId: string) {
    const now = currentTime();
    const due = await this.prisma.certificate.findMany({
      where: { organizationId, deletedAt: null, user: { deletedAt: null, status: 'active' }, AND: [{ OR: [{ course: { deletedAt: null } }, { longread: { deletedAt: null } }] }, { OR: [standingWhere('soon', now), standingWhere('expired', now)] }] },
      select: { id: true, organizationId: true, courseId: true, longreadId: true, userId: true, validUntil: true, course: { select: { title: true } }, longread: { select: { title: true } }, user: { select: { email: true, firstName: true, locale: true } } },
    });
    let notified = 0;
    for (const certificate of due) {
      if (!certificate.validUntil) continue;
      const recent = await this.prisma.notification.findFirst({
        where: { organizationId, userId: certificate.userId, type: 'certificate_expiring', createdAt: { gt: new Date(now.getTime() - REMINDER_PAUSE_MS) }, data: certificate.courseId ? { path: ['courseId'], equals: certificate.courseId } : { path: ['longreadId'], equals: certificate.longreadId ?? '' } },
        select: { id: true },
      });
      if (recent) continue;
      await announceExpiry(this.prisma, { ...certificate, validUntil: certificate.validUntil });
      await this.prisma.certificate.update({ where: { id: certificate.id }, data: { expiryNoticeAt: now } });
      notified += 1;
    }
    return { notified, candidates: due.length };
  }

  /** Opens a repeat pass of the course for the holder; nothing is added when the course is already assigned and not finished. */
  async reassign(certificateId: string, actor: TeamScopeActor) {
    const certificate = await this.certificates.getCertificate(certificateId, actor);
    const now = currentTime();
    const { longreadId, courseId } = certificate;
    if (longreadId) return { created: await reopenLongread(this.prisma, { ...certificate, longreadId }) };
    if (!courseId) throw new NotFoundException('Certificate subject not found');
    const open = await this.prisma.assignment.findFirst({
      where: { organizationId: certificate.organizationId, courseId, userId: certificate.userId, deletedAt: null, status: 'assigned' },
      select: { id: true },
    });
    if (open) return { created: false };
    if (!certificate.userId) throw new NotFoundException('Certificate holder not found');
    const lapsed = certificate.status === 'expired' || (certificate.validUntil != null && certificate.validUntil <= now);
    if (lapsed) {
      await this.prisma.progress.updateMany({
        where: { organizationId: certificate.organizationId, courseId, userId: certificate.userId, deletedAt: null, status: 'completed' },
        data: { status: 'in_progress', completedAt: null },
      });
    }
    await this.prisma.assignment.create({
      data: { organizationId: certificate.organizationId, courseId, userId: certificate.userId, source: 'recert', dueAt: new Date(now.getTime() + REASSIGN_DAYS * DAY_MS) },
    });
    return { created: true };
  }

  /** «Отозвать»: the certificate stays in the list as revoked and no longer counts as valid. Revoking a revoked one changes nothing. */
  async revoke(certificateId: string, actor: TeamScopeActor) {
    const certificate = await this.certificates.getCertificate(certificateId, actor);
    if (certificate.status === 'revoked') return { revoked: false };
    await this.prisma.certificate.update({ where: { id: certificate.id }, data: { status: 'revoked', revokedAt: currentTime() } });
    await this.auditLog.record({
      organizationId: certificate.organizationId, actorId: actor.id || null, action: 'certificate.revoked', targetType: 'certificate', targetId: certificate.id,
      summary: 'Revoked certificate', metadata: { courseId: certificate.courseId, longreadId: certificate.longreadId, userId: certificate.userId },
    });
    return { revoked: true };
  }
}
