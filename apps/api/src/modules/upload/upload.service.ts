import { Injectable } from '@nestjs/common';
import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { MultipartStorage } from './multipart-storage.js';

export type UploadResult = {
  objectKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

/** What the application stores and under which key. */
@Injectable()
export class UploadService extends MultipartStorage {
  async uploadMaterialFile(
    file: Express.Multer.File,
    organizationId: string,
    materialId: string,
  ): Promise<UploadResult> {
    return this.storeFile(file, this.createQuarantineObjectKey(organizationId, materialId));
  }

  createMaterialObjectKey(organizationId: string, materialId: string): string {
    return `organizations/${organizationId}/materials/${materialId}/${randomUUID()}`;
  }

  createQuarantineObjectKey(organizationId: string, materialId: string): string {
    return `quarantine/organizations/${organizationId}/materials/${materialId}/${randomUUID()}`;
  }

  async uploadChecklistItemPhoto(
    file: Express.Multer.File,
    organizationId: string,
    instanceId: string,
    itemId: string,
  ): Promise<UploadResult> {
    return this.storeFile(file, `organizations/${organizationId}/checklist-photos/${instanceId}/${itemId}/${randomUUID()}`);
  }

  async uploadAssessmentImage(file: Express.Multer.File, organizationId: string, extension: string): Promise<string> {
    const id = `${randomUUID()}.${extension}`;
    await this.put(`organizations/${organizationId}/assessment-images/${id}`, file.buffer, file.mimetype, file.size);
    return id;
  }

  async listAssessmentImages(organizationId: string, cursor?: string) {
    const { s3, bucket } = this.requireStorage();
    const prefix = `organizations/${organizationId}/assessment-images/`;
    const page = await s3.send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: prefix, ContinuationToken: cursor, MaxKeys: 24,
    }));
    return {
      ids: (page.Contents ?? []).flatMap(({ Key }) => Key?.startsWith(prefix) ? [Key.slice(prefix.length)] : []),
      nextCursor: page.NextContinuationToken ?? null,
    };
  }

  async uploadChecklistCover(file: Express.Multer.File, organizationId: string, checklistId: string): Promise<UploadResult> {
    return this.storeFile(file, `organizations/${organizationId}/checklist-covers/${checklistId}/${randomUUID()}`);
  }

  /** Stage 28.4: the own picture of a course card (tenant/course-scoped key `course-covers/`). */
  async uploadCourseCover(file: Express.Multer.File, organizationId: string, courseId: string): Promise<UploadResult> {
    return this.storeFile(file, `organizations/${organizationId}/course-covers/${courseId}/${randomUUID()}`);
  }

  /** Stage 28.5: the file a person attaches to their practical work (tenant/person-scoped key `work-submissions/`). */
  async uploadWorkFile(file: Express.Multer.File, organizationId: string, userId: string): Promise<UploadResult> {
    return this.storeFile(file, `organizations/${organizationId}/work-submissions/${userId}/${randomUUID()}`);
  }

  /** PR 421: an extra picture of a checklist (tenant/checklist-scoped key `checklist-photos/`). */
  async uploadChecklistSheetPhoto(file: Express.Multer.File, organizationId: string, checklistId: string): Promise<UploadResult> {
    return this.storeFile(file, `organizations/${organizationId}/checklist-photos/${checklistId}/${randomUUID()}`);
  }

  private async storeFile(file: Express.Multer.File, key: string): Promise<UploadResult> {
    await this.put(key, file.buffer, file.mimetype, file.size);
    return { objectKey: key, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size };
  }

  /** PR 509: a voice recording of a comment of a check (tenant/check-scoped key `checklist-voice/`); `mimeType` is the plain type from `validateVoiceNoteFile`. */
  async uploadChecklistVoiceNote(file: Express.Multer.File, mimeType: string, organizationId: string, instanceId: string): Promise<UploadResult> {
    const key = `organizations/${organizationId}/checklist-voice/${instanceId}/${randomUUID()}`;
    await this.put(key, file.buffer, mimeType, file.size);
    return { objectKey: key, fileName: 'voice', mimeType, sizeBytes: file.size };
  }

  async uploadOrganizationLogo(file: Express.Multer.File, organizationId: string): Promise<string> {
    const key = `organizations/${organizationId}/branding/${randomUUID()}`;
    await this.put(key, file.buffer, file.mimetype, file.size);
    return key;
  }

  /** Background picture of the start pages (sign-in, activation, badge); tenant-scoped key, read back through a short-lived address. */
  async uploadOrganizationBackground(file: Express.Multer.File, organizationId: string): Promise<string> {
    const key = `organizations/${organizationId}/start-backgrounds/${randomUUID()}`;
    await this.put(key, file.buffer, file.mimetype, file.size);
    return key;
  }

  /** PR 496: one processed variant of a person's photo, stored under a tenant/user-scoped key; keys never leave the server, pictures are read through `GET /users/:id/photo`. */
  async uploadUserPhoto(bytes: Buffer, mimeType: string, organizationId: string, userId: string, variant: 'full' | 'thumb'): Promise<string> {
    const key = `organizations/${organizationId}/users/${userId}/photo/${variant}-${randomUUID()}`;
    await this.put(key, bytes, mimeType, bytes.length);
    return key;
  }

  /** PR 355 follow-up: a copied checklist gets its own object, so replacing or removing one cover never touches the other. */
  copyChecklistCover(sourceKey: string, organizationId: string, checklistId: string): Promise<string> {
    return this.copyObject(sourceKey, `organizations/${organizationId}/checklist-covers/${checklistId}/${randomUUID()}`);
  }

  /** PR 421: a copied checklist gets its own object for every extra picture. */
  copyChecklistSheetPhoto(sourceKey: string, organizationId: string, checklistId: string): Promise<string> {
    return this.copyObject(sourceKey, `organizations/${organizationId}/checklist-photos/${checklistId}/${randomUUID()}`);
  }

  async promoteQuarantinedObject(quarantineKey: string, organizationId: string, materialId: string): Promise<string> {
    this.requireStorage();
    const objectKey = await this.copyObject(quarantineKey, this.createMaterialObjectKey(organizationId, materialId));
    await this.deleteObject(quarantineKey);
    return objectKey;
  }
}
