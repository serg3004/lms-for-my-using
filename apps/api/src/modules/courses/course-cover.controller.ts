import { BadRequestException, Controller, Delete, Get, Headers, Param, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { AuthGuard, isLearnerOnly, isOrgWideGrant, RolesGuard, Roles, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, validateUploadFile } from '../upload/public.js';
import { UploadService } from '../upload/public.js';
import { CourseCoverService } from './course-cover.service.js';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

type ImageResponse = {
  set(headers: Record<string, string>): ImageResponse;
  status(code: number): ImageResponse;
  send(body?: Buffer): ImageResponse;
};

/** Stage 28.4: the own picture of a course card: upload, show and remove. Who may edit a course may change its picture. */
@Controller('courses')
@UseGuards(AuthGuard, RolesGuard)
export class CourseCoverController {
  constructor(
    private readonly covers: CourseCoverService,
    private readonly courseAccess: CourseAccessPolicy,
    private readonly uploadService: UploadService,
  ) {}

  @Post(':id/cover')
  @Roles(...rolePolicies.coursesCreate)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }))
  async uploadCover(@Param('id') courseId: string, @UploadedFile() file: Express.Multer.File | undefined, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user, 'edit');
    if (!file) throw new BadRequestException('No file provided');
    if (!IMAGE_TYPES.has(file.mimetype)) throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be used as a course picture');
    validateUploadFile(file);
    const uploaded = await this.uploadService.uploadCourseCover(file, user.organizationId, courseId);
    try {
      return await this.covers.replaceCover(courseId, user.organizationId, user.id, uploaded);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }

  @Get(':id/cover/file')
  @Roles(...rolePolicies.coursesRead)
  async getCoverFile(@Param('id') courseId: string, @Headers('if-none-match') ifNoneMatch: string | undefined, @Req() request: AuthenticatedRequest, @Res() response: ImageResponse) {
    const user = request.currentUser!;
    await this.courseAccess.assertCourseAccess(courseId, user);
    const file = await this.covers.getCoverFile(courseId, user.organizationId, isLearnerOnly(user.roles) && !isOrgWideGrant(user));
    const etag = `"${file.version}"`;
    const headers = { 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
    if (ifNoneMatch === etag) { response.set(headers).status(304).send(); return; }
    response.set({ ...headers, 'Content-Length': String(file.bytes.length) }).send(file.bytes);
  }

  @Delete(':id/cover')
  @Roles(...rolePolicies.coursesCreate)
  async removeCover(@Param('id') courseId: string, @Req() request: AuthenticatedRequest) {
    await this.courseAccess.assertCourseAccess(courseId, request.currentUser!, 'edit');
    return this.covers.removeCover(courseId, request.currentUser!.organizationId, request.currentUser!.id);
  }
}
