import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { AuthGuard, isOrgWideGrant } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { OrganizationScope } from '../auth/public.js';
import { OrganizationScopeGuard } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ContentAccessGuard, ContentRead, CourseAccessGuard, CourseAccessPolicy, CourseScope, isContentReader } from '../course-access/public.js';
import {
  connectMaterialSchema,
  createCourseMaterialSchema,
  createLibraryMaterialSchema,
  CreateCourseMaterialInput,
  updateCourseMaterialStatusSchema,
  updateCourseMaterialSchema,
} from './course-materials.schemas.js';
import { folderFilterOf } from '../../common/folder-filter.schema.js';
import { CourseMaterialsService } from './course-materials.service.js';
import { UploadService } from '../upload/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, validateUploadFile } from '../upload/public.js';
import { StandaloneMaterialGuard } from './standalone-material.guard.js';
import { MaterialMalwareScanService } from './material-malware-scan.service.js';
import { MaterialMultipartUploadService } from './material-multipart-upload.service.js';
import { completeMultipartUploadSchema, initiateMultipartUploadSchema } from './multipart-upload.schemas.js';
import { Undoable, type KeepsFiles } from '../undo/public.js';

@Controller()
@UseGuards(AuthGuard, RolesGuard, ContentAccessGuard, CourseAccessGuard, StandaloneMaterialGuard)
export class CourseMaterialsController {
  constructor(
    private readonly courseMaterialsService: CourseMaterialsService,
    private readonly uploadService: UploadService,
    private readonly malwareScans: MaterialMalwareScanService,
    private readonly multipartUploads: MaterialMultipartUploadService,
    private readonly courseAccess: CourseAccessPolicy,
  ) {}

  private async hiddenFrom(user: NonNullable<AuthenticatedRequest['currentUser']>) {
    return isOrgWideGrant(user) ? [] : this.courseAccess.hiddenCourseIds(user);
  }

  @Post('materials/:id/file/multipart')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  initiateMultipartUpload(@Param('id') materialId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.multipartUploads.initiate(materialId, request.currentUser!.organizationId, initiateMultipartUploadSchema.parse(body));
  }

  @Post('materials/:id/file/multipart/:uploadId/complete')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  completeMultipartUpload(@Param('id') materialId: string, @Param('uploadId') uploadId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.multipartUploads.complete(materialId, request.currentUser!.organizationId, uploadId, completeMultipartUploadSchema.parse(body));
  }

  @Delete('materials/:id/file/multipart/:uploadId')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  abortMultipartUpload(@Param('id') materialId: string, @Param('uploadId') uploadId: string, @Req() request: AuthenticatedRequest) {
    return this.multipartUploads.abort(materialId, request.currentUser!.organizationId, uploadId);
  }

  @Get('material-library')
  @Roles(...rolePolicies.materialLibraryRead)
  async listMaterialLibrary(@Query() query: Record<string, unknown>, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.courseMaterialsService.listLibrary(user.organizationId, folderFilterOf(query), await this.hiddenFrom(user));
  }

  @Get('material-library/summary')
  @Roles(...rolePolicies.materialLibraryRead)
  async materialLibrarySummary(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.courseMaterialsService.librarySummary(user.organizationId, await this.hiddenFrom(user));
  }

  @Post('material-library')
  @Roles(...rolePolicies.courseMaterialsCreate)
  createLibraryMaterial(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.courseMaterialsService.createLibraryMaterial(user.organizationId, user.roles, createLibraryMaterialSchema.parse(body));
  }

  @Get('materials/:id/usage')
  @Roles(...rolePolicies.materialLibraryRead)
  @CourseScope('param', 'id', 'material')
  getMaterialUsage(@Param('id') materialId: string, @Req() request: AuthenticatedRequest) {
    return this.courseMaterialsService.materialUsage(materialId, request.currentUser!.organizationId);
  }

  @Post('courses/:courseId/materials/connect')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'courseId')
  connectMaterial(@Param('courseId') courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = connectMaterialSchema.parse(body);
    const user = request.currentUser!;
    return this.courseMaterialsService.connectMaterial(courseId, user.organizationId, user, input.materialId, input.lessonId ?? null);
  }

  @Undoable('materialConnection')
  @Delete('courses/:courseId/materials/:materialId/connection')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'courseId')
  disconnectMaterial(@Param('courseId') courseId: string, @Param('materialId') materialId: string, @Req() request: AuthenticatedRequest) {
    return this.courseMaterialsService.disconnectMaterial(courseId, request.currentUser!.organizationId, materialId);
  }

  @Get('courses/:courseId/materials')
  @Roles(...rolePolicies.courseMaterialsRead)
  @CourseScope('param', 'courseId')
  @ContentRead('course', 'courseId')
  listCourseMaterials(@Param('courseId') courseId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.courseMaterialsService.listCourseMaterials(courseId, user.organizationId, isContentReader(user));
  }

  @Get('materials/:id')
  @Roles(...rolePolicies.courseMaterialsRead)
  @CourseScope('param', 'id', 'material')
  @ContentRead('material', 'id')
  getCourseMaterial(@Param('id') materialId: string, @Req() request: AuthenticatedRequest) {
    return this.courseMaterialsService.getCourseMaterial(materialId, request.currentUser!.organizationId);
  }

  @Get('materials/:id/download')
  @Roles(...rolePolicies.courseMaterialsRead)
  @CourseScope('param', 'id', 'material')
  @ContentRead('material', 'id')
  async getMaterialDownload(@Param('id') materialId: string, @Req() request: AuthenticatedRequest) {
    const material = await this.courseMaterialsService.getMaterialStorageReference(
      materialId,
      request.currentUser!.organizationId,
    );
    if (material.status !== 'active') throw new NotFoundException('Material file not found');
    if (material.objectKey && material.scanStatus === 'available') {
      const expiresIn = Math.min(Math.max(Number(process.env['S3_PRESIGNED_TTL_SECONDS'] ?? 300), 1), 300);
      return {
        url: await this.uploadService.getPresignedUrl(material.objectKey, material.fileName ?? 'download', expiresIn),
        expiresIn,
      };
    }
    if (material.kind === 'link' && material.fileUrl) return { url: material.fileUrl, expiresIn: null };
    throw new NotFoundException('Material file not found');
  }

  @Post('materials/:id/file')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadMaterialFile(
    @Param('id') materialId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    validateUploadFile(file);
    const organizationId = request.currentUser!.organizationId;
    await this.courseMaterialsService.getMaterialStorageReference(materialId, organizationId);
    const uploaded = await this.uploadService.uploadMaterialFile(file, organizationId, materialId);
    const material = await this.courseMaterialsService.attachUploadedFile(materialId, organizationId, uploaded);
    await this.malwareScans.dispatch(materialId);
    return material;
  }

  @Delete('materials/:id/file')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  async deleteMaterialFile(@Param('id') materialId: string, @Req() request: AuthenticatedRequest) {
    const organizationId = request.currentUser!.organizationId;
    const material = await this.courseMaterialsService.getMaterialStorageReference(materialId, organizationId);
    const cleared = await this.courseMaterialsService.clearUploadedFile(materialId, organizationId, request.currentUser!.id);
    await this.removeStored(material);
    return cleared;
  }

  @Post('courses/:courseId/materials')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.courseMaterialsCreate)
  @OrganizationScope('body', 'organizationId')
  @CourseScope('param', 'courseId')
  createCourseMaterial(@Param('courseId') courseId: string, @Body() body: unknown) {
    const input: CreateCourseMaterialInput = createCourseMaterialSchema.parse({
      ...(typeof body === 'object' && body !== null ? body : {}),
      courseId,
    });

    return this.courseMaterialsService.createCourseMaterial(input);
  }

  @Patch('materials/:id/status')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  updateCourseMaterialStatus(
    @Param('id') materialId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = updateCourseMaterialStatusSchema.parse(body);
    return this.courseMaterialsService.updateCourseMaterialStatus(
      materialId,
      request.currentUser!.organizationId,
      input.status,
    );
  }

  @Patch('materials/:id')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  updateCourseMaterial(@Param('id') materialId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateCourseMaterialSchema.parse(body);
    return this.courseMaterialsService.updateCourseMaterial(materialId, request.currentUser!.organizationId, input);
  }

  @Undoable('material')
  @Delete('materials/:id')
  @Roles(...rolePolicies.courseMaterialsCreate)
  @CourseScope('param', 'id', 'material')
  async deleteCourseMaterial(@Param('id') materialId: string, @Req() request: AuthenticatedRequest & KeepsFiles) {
    const organizationId = request.currentUser!.organizationId;
    const material = await this.courseMaterialsService.getMaterialStorageReference(materialId, organizationId);
    const deleted = await this.courseMaterialsService.deleteCourseMaterial(materialId, organizationId);
    // While «Отменить» is possible the files stay; they are erased when it no longer is.
    if (!request.undoKeepsFiles) await this.removeStored(material);
    return deleted;
  }

  /** The record is changed first; an object the storage refuses to delete now is deleted again by the job queue. */
  private async removeStored({ objectKey, quarantineKey }: { objectKey: string | null; quarantineKey: string | null }) {
    for (const key of [objectKey, quarantineKey]) {
      if (key) await this.uploadService.deleteObject(key).catch(() => undefined);
    }
  }
}
