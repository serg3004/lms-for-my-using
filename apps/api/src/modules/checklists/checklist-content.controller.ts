import { ApiTags } from '@nestjs/swagger';
import { BadRequestException, Body, Controller, Logger, Get, Headers, Param, Patch, Post, Put, Delete, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService, validateUploadFile } from '../upload/public.js';
import { reorderSheetPhotosSchema, sheetPhotoCaptionSchema, updateSheetPhotoSchema } from './checklist-sheet-photos.js';
import { ChecklistsService } from './checklists.service.js';
import { ObjectAccessGuard, ObjectAccessScope } from '../object-access/public.js';
import { createChecklistItemGroupSchema, createChecklistItemSchema, updateChecklistItemGroupSchema, updateChecklistLayoutSchema, deleteChecklistItemGroupQuerySchema, updateChecklistItemSchema } from './checklists.schemas.js';
import { ALLOWED_ITEM_PHOTO_MIME_TYPES, sendPrivateImage, type FileDownloadResponse } from './checklist-http.js';
import { Undoable } from '../undo/public.js';

/** What a sheet is made of: pictures, criteria and groups. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistContentController {
  private readonly logger = new Logger(ChecklistContentController.name);

  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly uploadService: UploadService,
  ) {}

  // PR 355: cover image. The cover is private storage; GET returns a short-lived signed URL.
  @Post('checklists/:id/cover')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadCover(
    @Param('id') checklistId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_ITEM_PHOTO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be used as a cover');
    }
    validateUploadFile(file);
    const user = request.currentUser!;
    const uploaded = await this.uploadService.uploadChecklistCover(file, user.organizationId, checklistId);
    try {
      return await this.checklistsService.replaceCover(checklistId, user.organizationId, user.id, uploaded);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }

  @Get('checklists/:id/cover')
  @Roles(...rolePolicies.checklistInstancesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  getCover(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getCoverDownload(checklistId, user.organizationId, user.id, !isLearnerOnly(user.roles));
  }

  // PR 400: the picture itself, served by the API (the browser cannot reach the storage).
  @Get('checklists/:id/cover/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getCoverFile(@Param('id') checklistId: string, @Headers('if-none-match') ifNoneMatch: string | undefined, @Req() request: AuthenticatedRequest, @Res() response: FileDownloadResponse) {
    const user = request.currentUser!;
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getCoverFile(checklistId, user.organizationId, user.id, !isLearnerOnly(user.roles)));
  }

  @Delete('checklists/:id/cover')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async removeCover(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.removeCover(checklistId, request.currentUser!.organizationId, request.currentUser!.id);
  }

  // PR 421: extra pictures of a sheet (up to 6), shown to the employee during the pass.
  @Post('checklists/:id/photos')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadSheetPhoto(
    @Param('id') checklistId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_ITEM_PHOTO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be used as a picture');
    }
    validateUploadFile(file);
    const { caption } = sheetPhotoCaptionSchema.parse(body ?? {});
    // PR 432: step timings, so a slow or stuck upload shows where the time goes.
    const startedAt = Date.now();
    this.logger.log(`Sheet photo ${checklistId}: received ${file.size} bytes`);
    await this.checklistsService.assertSheetPhotoRoom(checklistId, user.organizationId);
    const uploaded = await this.uploadService.uploadChecklistSheetPhoto(file, user.organizationId, checklistId);
    this.logger.log(`Sheet photo ${checklistId}: stored after ${Date.now() - startedAt} ms`);
    try {
      const created = await this.checklistsService.addSheetPhoto(checklistId, user.organizationId, user.id, uploaded, caption);
      this.logger.log(`Sheet photo ${checklistId}: saved after ${Date.now() - startedAt} ms`);
      return created;
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }

  @Put('checklists/:id/photos/order')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async reorderSheetPhotos(@Param('id') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    return this.checklistsService.reorderSheetPhotos(checklistId, user.organizationId, reorderSheetPhotosSchema.parse(body).ids);
  }

  @Patch('checklists/:id/photos/:photoId')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async updateSheetPhoto(@Param('id') checklistId: string, @Param('photoId') photoId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    return this.checklistsService.updateSheetPhoto(checklistId, photoId, user.organizationId, updateSheetPhotoSchema.parse(body).caption);
  }

  @Delete('checklists/:id/photos/:photoId')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async removeSheetPhoto(@Param('id') checklistId: string, @Param('photoId') photoId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ checklistId }, user.organizationId, user);
    await this.checklistsService.removeSheetPhoto(checklistId, photoId, user.organizationId, user.id);
  }

  @Get('checklists/:id/photos/:photoId/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getSheetPhotoFile(@Param('id') checklistId: string, @Param('photoId') photoId: string, @Headers('if-none-match') ifNoneMatch: string | undefined, @Req() request: AuthenticatedRequest, @Res() response: FileDownloadResponse) {
    const user = request.currentUser!;
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getSheetPhotoFile(checklistId, photoId, user.organizationId, user.id, !isLearnerOnly(user.roles)));
  }

  // ---- Items ----
  @Get('checklists/:checklistId/items')
  @Roles(...rolePolicies.checklistsRead)
  listItems(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.listItems(checklistId, request.currentUser!.organizationId);
  }

  @Post('checklists/:checklistId/items')
  @Roles(...rolePolicies.checklistsCreate)
  async createItem(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = createChecklistItemSchema.parse(body);
    return this.checklistsService.createItem(checklistId, request.currentUser!.organizationId, input, request.currentUser!.locale);
  }

  @Patch('checklist-items/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async updateItem(@Param('id') itemId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ itemId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistItemSchema.parse(body);
    return this.checklistsService.updateItem(itemId, request.currentUser!.organizationId, input);
  }

  // PR 457: copy this criterion's explanation rule to the other criteria of the sheet with the same scale.
  @Post('checklist-items/:id/apply-note-rule')
  @Roles(...rolePolicies.checklistsCreate)
  async applyNoteRule(@Param('id') itemId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ itemId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.applyNoteRuleToScale(itemId, request.currentUser!.organizationId);
  }

  @Undoable('checklistItem') @Delete('checklist-items/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteItem(@Param('id') itemId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ itemId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.deleteItem(itemId, request.currentUser!.organizationId);
  }

  // ---- Item groups (PR 296 observation-sheet builder) ----
  @Get('checklists/:checklistId/groups')
  @Roles(...rolePolicies.checklistsRead)
  listItemGroups(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.listItemGroups(checklistId, request.currentUser!.organizationId);
  }

  @Post('checklists/:checklistId/groups')
  @Roles(...rolePolicies.checklistsCreate)
  async createItemGroup(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = createChecklistItemGroupSchema.parse(body);
    return this.checklistsService.createItemGroup(checklistId, request.currentUser!.organizationId, input);
  }

  @Patch('checklist-item-groups/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async updateItemGroup(@Param('id') groupId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ groupId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistItemGroupSchema.parse(body);
    return this.checklistsService.updateItemGroup(groupId, request.currentUser!.organizationId, input);
  }

  @Undoable('checklistItemGroup') @Delete('checklist-item-groups/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteItemGroup(@Param('id') groupId: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.assertCanEdit({ groupId }, user.organizationId, user);
    const { items } = deleteChecklistItemGroupQuerySchema.parse(query);
    return this.checklistsService.deleteItemGroup(groupId, user.organizationId, user.id, items);
  }

  @Put('checklists/:checklistId/layout')
  @Roles(...rolePolicies.checklistsCreate)
  async updateLayout(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistLayoutSchema.parse(body);
    return this.checklistsService.updateLayout(checklistId, request.currentUser!.organizationId, input);
  }

  @Post('checklist-item-groups/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  async copyItemGroup(@Param('id') groupId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ groupId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.copyItemGroup(groupId, request.currentUser!.organizationId);
  }
}
