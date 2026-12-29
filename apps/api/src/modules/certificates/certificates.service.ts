import { assessmentAttemptOrder, completedAssessmentAttempts, effectiveAssessmentResult, readAssessmentPolicy } from '../../common/assessment-policy.js';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { certificateSubjects, reopenLongread, withSubject } from '../../common/longread-certificate.js';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { UserRole } from '../auth/public.js';
import { isManagerTeamScoped, ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { IssueCertificateInput } from './certificates.schemas.js';
import { renderWithForm } from './certificate-form.service.js';
import { notifyExpiringCertificates } from './certificate-expiry-notice.js';
import type { CertificateRow } from './certificate-row.js';

const privilegedCertificateRoles: UserRole[] = ['admin', 'manager', 'instructor'];

const certificateSelect = {
  id: true,
  organizationId: true,
  courseId: true,
  longreadId: true,
  userId: true,
  assessmentAttemptId: true,
  assessmentResult: true,
  status: true,
  issuedAt: true,
  validUntil: true,
  revokedAt: true,
  createdAt: true,
  updatedAt: true,
  organization: {
    select: {
      id: true,
      name: true,
    },
  },
  ...certificateSubjects,
  user: {
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
    },
  },
} as const;

type CertificatePrisma = PrismaService & {
  certificate: {
    findMany(args: unknown): Promise<CertificateRow[]>;
    findFirst(args: unknown): Promise<CertificateRow | null>;
    create(args: unknown): Promise<CertificateRow>;
    update(args: unknown): Promise<CertificateRow>;
    count(args: unknown): Promise<number>;
  };
};

@Injectable()
export class CertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
  ) {}

  async listCertificates(actorOrId: TeamScopeActor | string, organizationOrPage: string | number, pageOrSize: number, legacyPageSize?: number) {
    const actor = typeof actorOrId === 'string'
      ? { id: actorOrId, organizationId: organizationOrPage as string, roles: [] as UserRole[] }
      : actorOrId;
    const page = typeof actorOrId === 'string' ? pageOrSize : organizationOrPage as number;
    const pageSize = typeof actorOrId === 'string' ? legacyPageSize! : pageOrSize;
    const skip = (page - 1) * pageSize;
    const organizationWide = actor.roles.some((role) => role === 'admin' || role === 'manager');
    const where = {
      organizationId: actor.organizationId,
      ...(!organizationWide ? { userId: actor.id } : {}),
      ...this.teamScope.userOwnedResource(actor),
      deletedAt: null,
    };
    const [items, total] = await Promise.all([
      this.certificatesPrisma.certificate.findMany({ where, orderBy: { issuedAt: 'desc' }, skip, take: pageSize, select: certificateSelect }),
      this.certificatesPrisma.certificate.count({ where }),
    ]);
    return { items: items.map(withSubject), page, pageSize, total };
  }

  async getCertificate(certificateId: string, actorOrId: TeamScopeActor | string, legacyOrganizationId?: string) {
    const actor = typeof actorOrId === 'string'
      ? { id: actorOrId, organizationId: legacyOrganizationId!, roles: [] as UserRole[] }
      : actorOrId;
    const organizationId = actor.organizationId;
    const certificate = await this.certificatesPrisma.certificate.findFirst({
      where: {
        id: certificateId,
        organizationId,
        ...this.teamScope.userOwnedResource(actor),
        deletedAt: null,
      },
      select: certificateSelect,
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found');
    }

    await this.ensureCertificateAccess(certificate.userId, actor.id, organizationId, actor);

    return withSubject(certificate);
  }

  async getCertificatePdf(certificateId: string, actor: TeamScopeActor) {
    const certificate = await this.getCertificate(certificateId, actor);
    return renderWithForm(this.prisma, certificate);
  }

  async issueCertificate(input: IssueCertificateInput, actorOrId: TeamScopeActor | string) {
    const actor = typeof actorOrId === 'string'
      ? { id: actorOrId, organizationId: input.organizationId, roles: [] as UserRole[] }
      : actorOrId;
    await this.ensureCertificateAccess(input.userId, actor.id, input.organizationId, actor);
    await this.ensureCourseExists(input.courseId, input.organizationId);
    await this.ensureUserExists(input.userId, input.organizationId);

    const existingCertificate = await this.certificatesPrisma.certificate.findFirst({
      where: {
        organizationId: input.organizationId,
        courseId: input.courseId,
        userId: input.userId,
        deletedAt: null,
      },
      select: certificateSelect,
    });

    // Stage 27.6: a certificate whose validity ran out is renewed by a repeat pass; any other existing one is returned as it is.
    const renewing = existingCertificate !== null && isLapsed(existingCertificate, new Date());
    if (existingCertificate && !renewing) {
      return withSubject(existingCertificate);
    }

    const assessmentAttempt = await this.findPassedAssessmentAttempt(input, renewing ? existingCertificate.validUntil ?? existingCertificate.issuedAt : undefined);
    const assessmentAttemptId = assessmentAttempt?.id ?? null;
    const isCourseCompleted = await this.isCourseCompleted(input.courseId, input.userId, input.organizationId);

    if (!isCourseCompleted && !assessmentAttemptId) {
      throw new ForbiddenException('Certificate is not available before course completion or passed assessment');
    }

    const issuedAt = new Date();
    const validUntil = await this.validUntilFor(input.courseId, input.organizationId, issuedAt);
    const data = {
      assessmentAttemptId,
      status: 'issued',
      issuedAt,
      validUntil,
      ...(existingCertificate ? { expiryNoticeAt: null } : {}),
      ...(assessmentAttempt?.effectiveResult ? { assessmentResult: assessmentAttempt.effectiveResult } : {}),
    };
    const created = existingCertificate
      ? await this.certificatesPrisma.certificate.update({ where: { id: existingCertificate.id }, data, select: certificateSelect })
      : await this.certificatesPrisma.certificate.create({
        data: { organizationId: input.organizationId, courseId: input.courseId, userId: input.userId, ...data },
        select: certificateSelect,
      });

    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId: actor.id || null,
      action: 'certificate.issued',
      targetType: 'certificate',
      targetId: created.id,
      summary: renewing ? 'Renewed certificate' : 'Issued certificate',
      metadata: { courseId: input.courseId, userId: input.userId },
    });

    return withSubject(created);
  }

  /**
   * Stage 27.6: marks the certificates whose validity ran out as expired and, for every certificate that is expired or
   * runs out within `leadDays`, opens one assignment of the course with source `recert` (due when the certificate ends,
   * or in `leadDays` if it already ended). A learner whose certificate expired starts the course over: lesson progress
   * is reset, so the repeat pass is real. Safe to run again: an open `recert` assignment is never doubled.
   */
  async sweepExpiry(organizationId: string | null, now: Date = new Date(), leadDays = 30) {
    const orgFilter = organizationId ? { organizationId } : {};
    const expired = await this.prisma.certificate.updateMany({
      where: { ...orgFilter, status: 'issued', deletedAt: null, validUntil: { not: null, lte: now } },
      data: { status: 'expired' },
    });
    const horizon = new Date(now.getTime() + leadDays * 86_400_000);
    const due = await this.prisma.certificate.findMany({
      where: { ...orgFilter, deletedAt: null, validUntil: { not: null, lte: horizon }, status: { in: ['issued', 'expired'] }, OR: [{ course: { deletedAt: null } }, { longread: { deletedAt: null } }] },
      select: { id: true, organizationId: true, courseId: true, longreadId: true, userId: true, status: true, validUntil: true, issuedAt: true },
    });
    let assignments = 0;
    for (const certificate of due) {
      // A longread is opened again ahead of the end, like the repeat assignment of a course: once for each certificate.
      if (certificate.longreadId) {
        if (await reopenLongread(this.prisma, { ...certificate, longreadId: certificate.longreadId }, certificate.issuedAt)) assignments += 1;
        continue;
      }
      if (!certificate.courseId) continue;
      const open = await this.prisma.assignment.findFirst({
        where: { organizationId: certificate.organizationId, courseId: certificate.courseId, userId: certificate.userId, source: 'recert', deletedAt: null, status: 'assigned', createdAt: { gte: certificate.issuedAt } },
        select: { id: true },
      });
      if (certificate.status === 'expired') {
        await this.prisma.progress.updateMany({
          where: { organizationId: certificate.organizationId, courseId: certificate.courseId, userId: certificate.userId, deletedAt: null, status: 'completed' },
          data: { status: 'in_progress', completedAt: null },
        });
      }
      if (open) continue;
      const stillValid = certificate.validUntil && certificate.validUntil > now;
      await this.prisma.assignment.create({
        data: {
          organizationId: certificate.organizationId, courseId: certificate.courseId, userId: certificate.userId, source: 'recert',
          dueAt: stillValid ? certificate.validUntil : new Date(now.getTime() + leadDays * 86_400_000),
        },
      });
      assignments += 1;
    }
    const notified = await notifyExpiringCertificates(this.prisma, orgFilter, now, leadDays);
    return { expired: expired.count, assignments, notified };
  }

  private async validUntilFor(courseId: string, organizationId: string, from: Date): Promise<Date | null> {
    const course = await this.prisma.course.findFirst({ where: { id: courseId, organizationId }, select: { certValidMonths: true } });
    if (!course?.certValidMonths) return null;
    const until = new Date(from);
    until.setUTCMonth(until.getUTCMonth() + course.certValidMonths);
    return until;
  }

  private get certificatesPrisma() {
    return this.prisma as CertificatePrisma;
  }

  private async ensureCourseExists(courseId: string, organizationId: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }
  }

  private async ensureUserExists(userId: string, organizationId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  private async ensureCertificateAccess(targetUserId: string, currentUserId: string, organizationId: string, actor: TeamScopeActor) {
    if (targetUserId === currentUserId) {
      return;
    }
    if (isManagerTeamScoped(actor)) {
      const user = await this.prisma.user.findFirst({
        where: { id: targetUserId, organizationId, ...this.teamScope.user(actor), deletedAt: null },
        select: { id: true },
      });
      if (user) return;
      throw new ForbiddenException('Certificate is not available for current user');
    }

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: currentUserId,
        organizationId,
        role: { in: privilegedCertificateRoles },
      },
      select: { id: true },
    });

    if (!membership) {
      throw new ForbiddenException('Certificate is not available for current user');
    }
  }

  private async isCourseCompleted(courseId: string, userId: string, organizationId: string) {
    const [totalLessons, completedLessons] = await Promise.all([
      this.prisma.lesson.count({
        where: {
          courseId,
          organizationId,
          deletedAt: null,
          status: 'published',
        },
      }),
      this.prisma.progress.count({
        where: {
          courseId,
          userId,
          organizationId,
          deletedAt: null,
          status: 'completed',
          lessonId: { not: null },
          lesson: {
            status: 'published',
            deletedAt: null,
          },
        },
      }),
    ]);

    return totalLessons > 0 && completedLessons >= totalLessons;
  }

  private async findPassedAssessmentAttempt(input: IssueCertificateInput, completedAfter?: Date) {
    const assessmentAttempt = await this.prisma.assessmentAttempt.findFirst({
      where: {
        ...(input.assessmentAttemptId ? { id: input.assessmentAttemptId } : { passed: true }),
        status: 'completed',
        organizationId: input.organizationId,
        userId: input.userId,
        countsTowardResults: true,
        deletedAt: null,
        ...(completedAfter ? { completedAt: { gt: completedAfter } } : {}),
        courseId: input.courseId,
        assessment: {
          deletedAt: null,
        },
      },
      orderBy: { completedAt: 'desc' },
      select: { id: true, passed: true, assessmentId: true, placementId: true, longreadRevisionId: true,
        assessment: { select: { policy: true, passingScore: true } } },
    });

    if (!assessmentAttempt) return null;
    const policy = readAssessmentPolicy(assessmentAttempt.assessment?.policy).attemptPolicy;
    if (!policy || assessmentAttempt.longreadRevisionId) return assessmentAttempt.passed ? { id: assessmentAttempt.id } : null;
    const attempts = await this.prisma.assessmentAttempt.findMany({
      where: completedAssessmentAttempts({ assessmentId: assessmentAttempt.assessmentId, userId: input.userId,
        organizationId: input.organizationId, placementId: assessmentAttempt.placementId, longreadRevisionId: null }),
      orderBy: assessmentAttemptOrder, select: { id: true, percentage: true, passed: true },
    });
    const effectiveResult = effectiveAssessmentResult(policy, attempts, assessmentAttempt.assessment.passingScore);
    return effectiveResult?.passed ? { id: effectiveResult.attemptId, effectiveResult } : null;
  }
}

/** Expired, or issued with an end date that has passed: such a certificate is renewed by a repeat pass. */
function isLapsed(certificate: { status: string; validUntil?: Date | null }, now: Date) {
  if (certificate.status === 'expired') return true;
  return certificate.status === 'issued' && certificate.validUntil != null && certificate.validUntil <= now;
}
