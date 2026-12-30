import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, isOrgWideGrant, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import { UploadService } from '../upload/public.js';
import { OpenMaterialsService } from './open-materials.service.js';
import { StandaloneMaterialGuard } from './standalone-material.guard.js';

/** Plan 28.12: the «Материалы» page of the user portal. */
@Controller('open-materials')
@UseGuards(AuthGuard, RolesGuard, StandaloneMaterialGuard)
export class OpenMaterialsController {
  constructor(
    private readonly openMaterials: OpenMaterialsService,
    private readonly uploadService: UploadService,
    private readonly courseAccess: CourseAccessPolicy,
  ) {}

  private async hiddenFrom(user: NonNullable<AuthenticatedRequest['currentUser']>) {
    return isOrgWideGrant(user) ? [] : this.courseAccess.hiddenCourseIds(user);
  }

  @Get()
  @Roles(...rolePolicies.courseMaterialsRead)
  async list(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.openMaterials.list(user, await this.hiddenFrom(user));
  }

  @Get(':id/download')
  @Roles(...rolePolicies.courseMaterialsRead)
  async download(@Param('id') materialId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const material = await this.openMaterials.find(materialId, user, await this.hiddenFrom(user));
    if (material.kind === 'link') return { url: material.fileUrl!, expiresIn: null };
    const expiresIn = Math.min(Math.max(Number(process.env['S3_PRESIGNED_TTL_SECONDS'] ?? 300), 1), 300);
    return { url: await this.uploadService.getPresignedUrl(material.objectKey!, material.fileName ?? 'download', expiresIn), expiresIn };
  }
}
