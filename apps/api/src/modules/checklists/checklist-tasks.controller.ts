import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { z } from 'zod';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES } from '../upload/public.js';
import { ChecklistTasksService } from './checklist-tasks.service.js';

const resolveTaskSchema = z.object({ resolution: z.string().trim().max(1000).default('') }).strict();
const reviewTaskSchema = z.object({ accept: z.boolean(), comment: z.string().trim().max(1000).optional() }).strict();
type PhotoResponse = { set(headers: Record<string, string>): PhotoResponse; send(body: Buffer): void };

/** Plan 28.11 (6). Everyone who takes part in checks may hold a task; what each one sees and may do is decided by the service. */
@Controller('checklist-tasks')
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistTasksController {
  constructor(private readonly tasks: ChecklistTasksService) {}

  @Get()
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  list(@Req() request: AuthenticatedRequest) {
    return this.tasks.list(request.currentUser!);
  }

  @Post(':taskId/done')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  done(@Param('taskId', ParseUUIDPipe) taskId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.tasks.resolve(request.currentUser!, taskId, resolveTaskSchema.parse(body ?? {}).resolution);
  }

  @Post(':taskId/review')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  review(@Param('taskId', ParseUUIDPipe) taskId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.tasks.review(request.currentUser!, taskId, reviewTaskSchema.parse(body));
  }

  @Post(':taskId/photo')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }))
  attach(@Param('taskId', ParseUUIDPipe) taskId: string, @UploadedFile() file: Express.Multer.File | undefined, @Req() request: AuthenticatedRequest) {
    return this.tasks.attachPhoto(request.currentUser!, taskId, file);
  }

  @Get(':taskId/photo')
  @Roles(...rolePolicies.checklistSessionsRunOwn)
  async photo(@Param('taskId', ParseUUIDPipe) taskId: string, @Req() request: AuthenticatedRequest, @Res() response: PhotoResponse) {
    const file = await this.tasks.photo(request.currentUser!, taskId);
    response.set({ 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Length': String(file.bytes.length) }).send(file.bytes);
  }
}
