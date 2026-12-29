import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { certificateTitle } from '../../common/longread-certificate.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { certificateDesignSchema, readCertificateDesign, type CertificateDesign } from './certificate-design.js';
import { certificateVerificationCode, renderCertificatePdf } from './certificate-pdf.js';

const webAddress = () => (process.env['FRONTEND_URL'] ?? '').split(',')[0]!.trim().replace(/\/+$/, '');
const codeShape = /^LMS-([0-9A-F]{10})$/;

/** The range of ids that start with the ten letters of a certificate number. */
function idRange(hex: string) {
  const head = `${hex.slice(0, 8)}-${hex.slice(8, 10)}`.toLowerCase();
  return { gte: `${head}00-0000-0000-000000000000`, lte: `${head}ff-ffff-ffff-ffffffffffff` };
}

/** Stage 28.10: the organization's certificate form, and the check of a certificate by the number printed on it. */
@Injectable()
export class CertificateFormService {
  constructor(private readonly prisma: PrismaService, private readonly auditLog: AuditLogService = new AuditLogService(prisma)) {}

  async design(organizationId: string): Promise<CertificateDesign> {
    const organization = await this.prisma.organization.findFirst({ where: { id: organizationId }, select: { certificateDesign: true } });
    return readCertificateDesign(organization?.certificateDesign);
  }

  async save(actor: { id: string; organizationId: string }, input: unknown) {
    const design = certificateDesignSchema.parse(input);
    const kept = Object.fromEntries(Object.entries(design).filter(([, value]) => value !== ''));
    await this.prisma.organization.update({
      where: { id: actor.organizationId },
      data: { certificateDesign: Object.keys(kept).length ? (kept as Prisma.InputJsonObject) : Prisma.DbNull },
    });
    await this.auditLog.record({
      organizationId: actor.organizationId, actorId: actor.id, action: 'organization.certificate_design_updated',
      targetType: 'organization', targetId: actor.organizationId, summary: 'The certificate form was changed',
    });
    return kept as CertificateDesign;
  }

  /** The form as it is being edited, filled with a sample person; nothing is saved. */
  async preview(actor: { id: string; organizationId: string }, input: unknown) {
    const design = certificateDesignSchema.parse(input);
    const [organization, person] = await Promise.all([
      this.prisma.organization.findFirst({ where: { id: actor.organizationId }, select: { name: true } }),
      this.prisma.user.findFirst({ where: { id: actor.id, organizationId: actor.organizationId }, select: { firstName: true, lastName: true, email: true, locale: true } }),
    ]);
    return renderCertificatePdf({
      id: '00000000-0000-0000-0000-000000000000', status: 'issued', issuedAt: new Date(),
      organization: organization ?? undefined, course: { title: '«Охрана труда»' }, user: person ?? undefined,
    }, design, webAddress());
  }

  /** The PDF of a certificate the caller already may read. */
  async render(certificate: Parameters<typeof renderCertificatePdf>[0] & { organizationId: string; userId: string }) {
    const [design, holder] = await Promise.all([
      this.design(certificate.organizationId),
      this.prisma.user.findFirst({ where: { id: certificate.userId, organizationId: certificate.organizationId }, select: { firstName: true, lastName: true, email: true, locale: true } }),
    ]);
    return renderCertificatePdf({ ...certificate, user: holder ?? certificate.user }, design, webAddress());
  }

  /** Anyone holding a certificate can ask whether its number is real; only what is printed on it is answered. */
  async verify(input: string) {
    const code = input.trim().toUpperCase().replace(/\s+/g, '');
    const hex = codeShape.exec(code)?.[1];
    if (!hex) return { found: false as const };
    const certificate = await this.prisma.certificate.findFirst({
      where: { id: idRange(hex), deletedAt: null },
      orderBy: { issuedAt: 'desc' },
      select: {
        id: true, status: true, issuedAt: true, validUntil: true,
        organization: { select: { name: true } }, longreadId: true, course: { select: { title: true } }, longread: { select: { title: true } }, user: { select: { firstName: true, lastName: true } },
      },
    });
    if (!certificate) return { found: false as const };
    const expired = certificate.status === 'expired' || (certificate.status === 'issued' && !!certificate.validUntil && certificate.validUntil.getTime() < Date.now());
    return {
      found: true as const,
      code: certificateVerificationCode(certificate.id),
      holder: `${certificate.user.firstName} ${certificate.user.lastName}`.trim(),
      course: certificateTitle(certificate),
      ...(certificate.longreadId ? { longread: true as const } : {}),
      organization: certificate.organization.name,
      issuedAt: certificate.issuedAt,
      validUntil: certificate.validUntil,
      status: certificate.status === 'revoked' ? 'revoked' as const : expired ? 'expired' as const : 'valid' as const,
    };
  }
}

/** For the certificate service, which only needs the finished PDF in the organization's form. */
export function renderWithForm(prisma: PrismaService, certificate: Parameters<CertificateFormService['render']>[0]) {
  return new CertificateFormService(prisma).render(certificate);
}
