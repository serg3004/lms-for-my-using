import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, repairUploadedFileName, UploadService, validateUploadFile } from '../upload/public.js';
import { acceptWorkSchema, listWorkQuerySchema, returnWorkSchema, submitWorkSchema } from './work-submissions.schemas.js';
import { WorkSubmissionsService, type StoredWorkFile } from './work-submissions.service.js';

type FileResponse = { set(headers: Record<string, string>): FileResponse; send(body: Buffer): FileResponse };

function parse<T>(schema: { safeParse(value: unknown): { success: boolean; data?: T } }, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException('Invalid work submission request');
  return result.data as T;
}

/** Stage 28.5: practical work of lessons. */
@Controller('work-submissions')
@UseGuards(AuthGuard, RolesGuard)
export class WorkSubmissionsController {
  constructor(private readonly works: WorkSubmissionsService, private readonly uploadService: UploadService) {}

  @Get()
  @Roles(...rolePolicies.workReview)
  list(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.works.list(request.currentUser!, parse(listWorkQuerySchema, query).status);
  }

  @Get('mine')
  @Roles(...rolePolicies.workSubmit)
  mine(@Query('lessonId', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.works.mine(request.currentUser!, lessonId);
  }

  @Post()
  @Roles(...rolePolicies.workSubmit)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }))
  async submit(@Body() body: unknown, @UploadedFile() file: Express.Multer.File | undefined, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const input = parse(submitWorkSchema, { ...(body as Record<string, unknown>) });
    if (!file && !input.text) throw new BadRequestException('Attach a file or describe what has been done');
    if (!file) return this.works.submit(user, input, null);
    file.originalname = repairUploadedFileName(file.originalname);
    validateUploadFile(file);
    await this.works.assertMaySubmit(user, input.lessonId);
    const uploaded = await this.uploadService.uploadWorkFile(file, user.organizationId, user.id);
    const stored: StoredWorkFile = { objectKey: uploaded.objectKey, fileName: file.originalname, mimeType: file.mimetype };
    try {
      return await this.works.submit(user, input, stored);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }

  @Post(':id/accept')
  @HttpCode(200)
  @Roles(...rolePolicies.workReview)
  accept(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.works.accept(request.currentUser!, id, parse(acceptWorkSchema, body));
  }

  @Post(':id/return')
  @HttpCode(200)
  @Roles(...rolePolicies.workReview)
  sendBack(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.works.sendBack(request.currentUser!, id, parse(returnWorkSchema, body));
  }

  @Get(':id/file')
  @Roles(...rolePolicies.workSubmit)
  async file(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Res() response: FileResponse) {
    const file = await this.works.file(request.currentUser!, id);
    const disposition = file.mimeType.startsWith('image/') ? 'inline' : 'attachment';
    response.set({
      'Content-Type': file.mimeType,
      'Content-Length': String(file.bytes.length),
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    }).send(file.bytes);
  }
}
