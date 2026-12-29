import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES } from '../upload/public.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadPicturesService } from './longread-pictures.service.js';
import { createLongreadFilesSchema, LongreadFilesService, offlineFileQuerySchema } from './longread-files.service.js';

const completeSchema = z.object({ parts: z.array(z.object({ partNumber: z.number().int().min(1).max(7), etag: z.string().min(1).max(256) }).strict()).min(1).max(7) }).strict();
const listSchema = z.object({ kind: z.literal('image'), scope: z.literal('library').optional() }).strict();
const downloadSchema = z.object({ version: z.coerce.number().int().positive().optional(), courseId: z.string().uuid().optional() }).strict();

/**
 * PR 549: the files of a longread by the longread's id, so a longread used in no course has pictures, audio, video and
 * attachments too. Same checks and storage as the lesson routes; authors are found by the longread (not by a course).
 */
@Controller('longreads/:id/files')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadEntityFilesController {
  constructor(private readonly files: LongreadFilesService, private readonly entities: LongreadEntityService, private readonly pictures: LongreadPicturesService) {}

  @Post() @Roles(...rolePolicies.lessonsCreate)
  async create(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.create({ longreadId: id }, req.currentUser!.organizationId, createLongreadFilesSchema.parse(body));
  }
  /** PR 635: "choose from uploaded": the checked pictures of this longread, or with `scope=library` of every longread the person edits. */
  @Get() @Roles(...rolePolicies.lessonsCreate)
  async list(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    const { scope } = listSchema.parse(query);
    await this.entities.assertAuthor(id, req.currentUser!);
    return scope ? this.pictures.library(req.currentUser!) : this.files.listImages({ longreadId: id }, req.currentUser!.organizationId);
  }
  @Get(':fileId') @Roles(...rolePolicies.lessonsCreate)
  async get(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.get({ longreadId: id }, fileId, req.currentUser!.organizationId);
  }
  /** An unused uploaded file (also one stuck in the check) can be removed by an author. */
  @Delete(':fileId') @Roles(...rolePolicies.lessonsCreate)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.remove({ longreadId: id }, fileId, req.currentUser!.organizationId);
  }
  @Post(':fileId/content') @Roles(...rolePolicies.lessonsCreate)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }))
  async upload(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @UploadedFile() file: Express.Multer.File | undefined, @Req() req: AuthenticatedRequest) {
    if (!file) throw new BadRequestException('No file provided');
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.upload({ longreadId: id }, fileId, req.currentUser!.organizationId, file);
  }
  /** The bytes of a picture, for its author: cropping, and taking it from one longread into another. */
  @Get(':fileId/content') @Header('Cache-Control', 'private, no-store') @Roles(...rolePolicies.lessonsCreate)
  async content(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.pictures.content({ longreadId: id }, fileId, req.currentUser!.organizationId);
  }
  @Post(':fileId/multipart') @Roles(...rolePolicies.lessonsCreate)
  async initiate(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.initiate({ longreadId: id }, fileId, req.currentUser!.organizationId);
  }
  @Post(':fileId/multipart/:uploadId/complete') @Roles(...rolePolicies.lessonsCreate)
  async complete(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Param('uploadId') uploadId: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.complete({ longreadId: id }, fileId, req.currentUser!.organizationId, uploadId, completeSchema.parse(body));
  }
  @Delete(':fileId/multipart/:uploadId') @Roles(...rolePolicies.lessonsCreate)
  async abort(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Param('uploadId') uploadId: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.abort({ longreadId: id }, fileId, req.currentUser!.organizationId, uploadId);
  }
  @Get(':fileId/preview') @Roles(...rolePolicies.lessonsCreate)
  async preview(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.files.url({ longreadId: id }, fileId, req.currentUser!, true);
  }
  /** A reader opens the file through the place they read in: the course named by `courseId`, or the longread on its own. */
  @Get(':fileId/download') @Roles(...rolePolicies.lessonsRead)
  async download(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    const { version, courseId } = downloadSchema.parse(query);
    const place = courseId ? await this.entities.lessonInCourse(id, courseId, req.currentUser!.organizationId) : { longreadId: id };
    return this.files.url({ longreadId: id }, fileId, req.currentUser!, false, version, place);
  }
  @Get(':fileId/offline-content') @Header('Cache-Control', 'private, no-store') @Roles(...rolePolicies.lessonsRead)
  offlineContent(@Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    return this.files.offlineContent({ longreadId: id }, fileId, req.currentUser!, offlineFileQuerySchema.parse(query));
  }
}
