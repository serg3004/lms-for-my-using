import { ApiTags } from '@nestjs/swagger';
import { presentLearnerInstance } from './checklist-learner-result.js';
import { BadRequestException, Body, Controller, NotFoundException, Get, Headers, Param, Patch, Post, Delete, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService, validateUploadFile } from '../upload/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistsService } from './checklists.service.js';
import { skipChecklistItemSchema, submitChecklistItemResultSchema } from './checklists.schemas.js';
import { ALLOWED_ITEM_PHOTO_MIME_TYPES, sendPrivateImage, type FileDownloadResponse } from './checklist-http.js';

/** Answering the criteria of an assigned check. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistAnswersController {
  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly uploadService: UploadService,
    private readonly reviewAccess: ChecklistReviewAccessService,
  ) {}

  @Patch('checklist-instances/:instanceId/items/:itemId')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async submitItemResult(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = submitChecklistItemResultSchema.parse(body);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.submitItemResult(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
      input,
    ), isObserver || !isLearnerOnly(user.roles));
  }

  @Delete('checklist-instances/:instanceId/items/:itemId/answer')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async clearItemAnswer(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.clearItemAnswer(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
    ), isObserver || !isLearnerOnly(user.roles));
  }

  @Post('checklist-instances/:instanceId/items/:itemId/skip')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async skipItem(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = skipChecklistItemSchema.parse(body);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.skipItem(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
      input,
    ), isObserver || !isLearnerOnly(user.roles));
  }

  @Post('checklist-instances/:instanceId/items/:itemId/photo')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadItemPhoto(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_ITEM_PHOTO_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be attached');
    }
    validateUploadFile(file);
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    const isPrivileged = isObserver || !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    await this.checklistsService.assertInstanceWritable(
      instanceId,
      user.organizationId,
      user.id,
      isPrivileged,
    );
    const uploaded = await this.uploadService.uploadChecklistItemPhoto(file, user.organizationId, instanceId, itemId);
    try {
      return presentLearnerInstance(await this.checklistsService.attachItemPhoto(
        instanceId,
        itemId,
        user.organizationId,
        user.id,
        isPrivileged,
        uploaded,
      ), isPrivileged);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }

  // PR 406а: same access rules as the upload above; only while the sheet is still writable.
  @Delete('checklist-instances/:instanceId/items/:itemId/photo')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  async removeItemPhoto(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    const isPrivileged = isObserver || !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return presentLearnerInstance(await this.checklistsService.removeItemPhoto(instanceId, itemId, user.organizationId, user.id, isPrivileged), isPrivileged);
  }

  @Get('checklist-instances/:instanceId/items/:itemId/photo')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getItemPhoto(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    return this.checklistsService.getItemPhotoDownload(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
    );
  }

  // PR 400: the photo itself, same access rules as the signed-URL route above.
  @Get('checklist-instances/:instanceId/items/:itemId/photo/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getItemPhotoFile(
    @Param('instanceId') instanceId: string,
    @Param('itemId') itemId: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: FileDownloadResponse,
  ) {
    const user = request.currentUser!;
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (!isLearnerOnly(user.roles) && !isObserver) {
      await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    }
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getItemPhotoFile(
      instanceId,
      itemId,
      user.organizationId,
      user.id,
      isObserver || !isLearnerOnly(user.roles),
    ));
  }
}
