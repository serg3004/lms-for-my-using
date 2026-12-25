import { Body, Controller, Get, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';

import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { CourseAccessGuard, CourseScope } from '../course-access/public.js';
import { CertificateStandingService, certificateListQuerySchema } from './certificate-standing.service.js';
import { CertificatesService } from './certificates.service.js';
import { IssueCertificateInput, issueCertificateSchema } from './certificates.schemas.js';

type CertificateDownloadResponse = {
  set(headers: Record<string, string>): CertificateDownloadResponse;
  send(body: Buffer): CertificateDownloadResponse;
};

@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService, private readonly standing: CertificateStandingService) {}

  @Get()
  @UseGuards(AuthGuard, RolesGuard, CourseAccessGuard)
  @Roles(...rolePolicies.certificatesRead)
  listCertificates(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.standing.list(request.currentUser!, certificateListQuerySchema.parse(query));
  }

  /** Stage 27.6: mark lapsed certificates and open the repeat-pass assignments of the caller's organization. */
  @Post('expiry-sweep')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  sweepExpiry(@Req() request: AuthenticatedRequest) {
    return this.certificatesService.sweepExpiry(request.currentUser!.organizationId);
  }

  /** Plan 28.3: reminds everyone whose certificate ends within 30 days or has ended (one reminder a day per person and course). */
  @Post('expiry-reminders')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  remindExpiring(@Req() request: AuthenticatedRequest) {
    return this.standing.remindAll(request.currentUser!.organizationId);
  }

  /** Plan 28.3: «Назначить повторно», a repeat pass of the course for the holder of one certificate. */
  @Post(':id/reassign')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @CourseScope('param', 'id', 'certificate')
  reassign(@Param('id') certificateId: string, @Req() request: AuthenticatedRequest) {
    return this.standing.reassign(certificateId, request.currentUser!);
  }

  /** Plan 28.3: «Отозвать» in the window of a certificate. */
  @Post(':id/revoke')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @CourseScope('param', 'id', 'certificate')
  revoke(@Param('id') certificateId: string, @Req() request: AuthenticatedRequest) {
    return this.standing.revoke(certificateId, request.currentUser!);
  }

  @Get(':id/pdf')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(...rolePolicies.certificatesRead)
  @CourseScope('param', 'id', 'certificate')
  async downloadCertificate(
    @Param('id') certificateId: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: CertificateDownloadResponse,
  ) {
    const pdf = await this.certificatesService.getCertificatePdf(certificateId, request.currentUser!);
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="certificate-${certificateId}.pdf"`,
      'Content-Length': String(pdf.length),
      'Cache-Control': 'private, no-store',
    });
    response.send(pdf);
  }

  @Get(':id')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(...rolePolicies.certificatesRead)
  @CourseScope('param', 'id', 'certificate')
  getCertificate(@Param('id') certificateId: string, @Req() request: AuthenticatedRequest) {
    return this.certificatesService.getCertificate(
      certificateId,
      request.currentUser!,
    );
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.certificatesCreate)
  @OrganizationScope('body', 'organizationId')
  @CourseScope('body', 'courseId')
  issueCertificate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input: IssueCertificateInput = issueCertificateSchema.parse(body);

    return this.certificatesService.issueCertificate(input, request.currentUser!);
  }
}
