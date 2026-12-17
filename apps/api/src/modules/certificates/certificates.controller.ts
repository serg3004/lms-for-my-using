import { Body, Controller, Get, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';

import { paginationQuerySchema } from '../../common/pagination.schema.js';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { CourseAccessGuard, CourseScope } from '../course-access/public.js';
import { CertificatesService } from './certificates.service.js';
import { IssueCertificateInput, issueCertificateSchema } from './certificates.schemas.js';

type CertificateDownloadResponse = {
  set(headers: Record<string, string>): CertificateDownloadResponse;
  send(body: Buffer): CertificateDownloadResponse;
};

@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Get()
  @UseGuards(AuthGuard, RolesGuard, CourseAccessGuard)
  @Roles(...rolePolicies.certificatesRead)
  listCertificates(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    const { page, pageSize } = paginationQuerySchema.parse(query);
    return this.certificatesService.listCertificates(request.currentUser!, page, pageSize);
  }

  /** Stage 27.6: mark lapsed certificates and open the repeat-pass assignments of the caller's organization. */
  @Post('expiry-sweep')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  sweepExpiry(@Req() request: AuthenticatedRequest) {
    return this.certificatesService.sweepExpiry(request.currentUser!.organizationId);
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
