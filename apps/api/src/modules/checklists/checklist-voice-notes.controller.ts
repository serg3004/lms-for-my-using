import { ApiTags } from '@nestjs/swagger';
import { BadRequestException, Body, Controller, NotFoundException, Get, Headers, Param, ParseUUIDPipe, Post, Delete, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { validateVoiceNoteFile, MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService } from '../upload/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { voiceNoteFieldsSchema, type VoiceKind } from './checklist-voice-notes.js';
import { ChecklistsService } from './checklists.service.js';
import { sendPrivateImage, type FileDownloadResponse } from './checklist-http.js';

/** Voice recordings of a check. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistVoiceNotesController {
  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly uploadService: UploadService,
    private readonly reviewAccess: ChecklistReviewAccessService,
  ) {}

  // PR 509: voice recordings of the comment of an answer. Write access is the answer photo's; the file is served only through the API.
  private async voiceActor(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string, write: boolean) {
    const isObserver = await this.reviewAccess.isAssignedObserver(user, instanceId);
    if (write && !isObserver && !rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) {
      throw new NotFoundException('Checklist assignment not found');
    }
    const isPrivileged = isObserver || !isLearnerOnly(user.roles);
    if (isPrivileged && !isObserver) await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return isPrivileged;
  }

  /** PR 511: dictation and voice as this check should offer them (organization policy combined with the checklist's mode). */
  @Get('checklist-instances/:instanceId/voice-settings')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getVoiceSettings(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.getVoiceSettings(instanceId, user.organizationId, user.id, await this.voiceActor(user, instanceId, false));
  }

  /** PR 512: a reviewer's voice comment follows the review: the reviewer roles, access to this check, and the check waits for review. */
  private async reviewerVoiceActor(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string) {
    if (!rolePolicies.checklistReviewWrite.some((role) => user.roles.includes(role))) throw new NotFoundException('Checklist assignment not found');
    await this.reviewAccess.assertReviewerCanAccess(user, instanceId);
    return true;
  }

  private voiceWriteActor(user: NonNullable<AuthenticatedRequest['currentUser']>, instanceId: string, place: VoiceKind['place']) {
    return place === 'reviewer_comment' ? this.reviewerVoiceActor(user, instanceId) : this.voiceActor(user, instanceId, true);
  }

  @Get('checklist-instances/:instanceId/voice-notes')
  @Roles(...rolePolicies.checklistInstancesRead)
  async listVoiceNotes(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.listVoiceNotes(instanceId, user.organizationId, user.id, await this.voiceActor(user, instanceId, false));
  }

  @Post('checklist-instances/:instanceId/items/:itemId/voice-notes')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn, ...rolePolicies.checklistReviewWrite)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadVoiceNote(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const fields = voiceNoteFieldsSchema.parse(body ?? {});
    if (fields.place === 'summary') throw new BadRequestException('A summary recording has no criterion');
    return this.storeVoiceNote(instanceId, itemId, file, fields, request);
  }

  /** PR 512: the session's closing texts (strengths, development areas, next steps) have no criterion. */
  @Post('checklist-instances/:instanceId/voice-notes')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BUFFERED_UPLOAD_SIZE_BYTES } }),
  )
  async uploadSummaryVoiceNote(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const fields = voiceNoteFieldsSchema.parse(body ?? {});
    if (fields.place !== 'summary') throw new BadRequestException('Use the criterion route for this recording');
    return this.storeVoiceNote(instanceId, null, file, fields, request);
  }

  private async storeVoiceNote(
    instanceId: string,
    itemId: string | null,
    file: Express.Multer.File | undefined,
    fields: ReturnType<typeof voiceNoteFieldsSchema.parse>,
    request: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    const mimeType = validateVoiceNoteFile(file);
    const user = request.currentUser!;
    const kind: VoiceKind = { place: fields.place, field: fields.field ?? null };
    const isPrivileged = await this.voiceWriteActor(user, instanceId, fields.place);
    const slot = { instanceId, itemId, kind, replaceId: fields.replaceId, durationMs: fields.durationMs };
    const actor = { organizationId: user.organizationId, requesterId: user.id, isPrivileged };
    await this.checklistsService.assertVoiceNoteRoom(slot, actor);
    const uploaded = await this.uploadService.uploadChecklistVoiceNote(file, mimeType, user.organizationId, instanceId);
    try {
      return await this.checklistsService.addVoiceNote(slot, uploaded, actor);
    } catch (error) {
      await this.uploadService.deleteObject(uploaded.objectKey).catch(() => undefined);
      throw error;
    }
  }

  @Get('checklist-instances/:instanceId/voice-notes/:noteId/file')
  @Roles(...rolePolicies.checklistInstancesRead)
  async getVoiceNoteFile(
    @Param('instanceId', ParseUUIDPipe) instanceId: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: FileDownloadResponse,
  ) {
    const user = request.currentUser!;
    sendPrivateImage(ifNoneMatch, response, await this.checklistsService.getVoiceNoteFile(instanceId, noteId, user.organizationId, user.id, await this.voiceActor(user, instanceId, false)));
  }

  @Delete('checklist-instances/:instanceId/voice-notes/:noteId')
  @Roles(...rolePolicies.checklistItemResultsWrite, ...rolePolicies.checklistSessionsRunOwn, ...rolePolicies.checklistReviewWrite)
  async removeVoiceNote(@Param('instanceId', ParseUUIDPipe) instanceId: string, @Param('noteId', ParseUUIDPipe) noteId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const place = await this.checklistsService.getVoiceNotePlace(instanceId, noteId, user.organizationId);
    await this.checklistsService.removeVoiceNote(instanceId, noteId, user.organizationId, user.id, await this.voiceWriteActor(user, instanceId, place));
  }
}
