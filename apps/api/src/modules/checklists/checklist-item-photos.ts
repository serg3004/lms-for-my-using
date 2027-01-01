import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService } from '../upload/public.js';
import type { ChecklistRecompute } from './checklist-recompute.js';
import type { ChecklistWriteGuard } from './checklist-write-guard.js';

/** Which criterion of which check, and who asks. */
type Evidence = [instanceId: string, itemId: string, organizationId: string, requesterId: string, isPrivileged: boolean];
type Access = { instanceId: string; itemId: string; organizationId: string; requesterId: string; isPrivileged: boolean };

/** Photos given as evidence for a criterion. */
export class ChecklistItemPhotos {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guard: ChecklistWriteGuard,
    private readonly uploadService: UploadService,
    private readonly recompute: ChecklistRecompute,
    private readonly auditLog: AuditLogService,
  ) {}

  async attachItemPhoto(...args: [...Evidence, photo: { objectKey: string; fileName: string; mimeType: string; sizeBytes: number }]) {
    const [instanceId, itemId, organizationId, requesterId, isPrivileged, photo] = args;
    const instance = await this.writableForPhoto({ instanceId, itemId, organizationId, requesterId, isPrivileged });

    const existing = await this.prisma.checklistItemResult.findUnique({
      where: { instanceId_itemId: { instanceId, itemId } },
      select: { photoObjectKey: true },
    });

    if (!existing) {
      throw new BadRequestException('Mark this item before attaching a photo');
    }

    const previousObjectKey = existing.photoObjectKey;

    await this.prisma.checklistItemResult.update({
      where: { instanceId_itemId: { instanceId, itemId } },
      data: {
        photoObjectKey: photo.objectKey,
        photoFileName: photo.fileName,
        photoMimeType: photo.mimeType,
        photoSizeBytes: photo.sizeBytes,
      },
    });

    if (previousObjectKey) {
      await this.uploadService.deleteObject(previousObjectKey).catch(() => undefined);
    }

    const updated = await this.recompute.recomputeInstance(instanceId, organizationId);
    await this.guard.recordMutationEvents({ organizationId, instanceId, actorUserId: requesterId, itemId, eventType: 'photo_attached' }, instance.status, updated.status);
    return updated;
  }

  private async writableForPhoto({ instanceId, organizationId, requesterId, isPrivileged }: Access) {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: { id: true, userId: true, status: true, dueAt: true, session: { select: { observerId: true, deletedAt: true } } },
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');
    await this.guard.assertWritableInstance(instance, { organizationId, requesterId, isPrivileged });
    return instance;
  }

  /**
   * PR 406а: removes the photo of one criterion while the sheet can still be edited. The answer stays;
   * a required photo that is gone puts the criterion (and, if it was finished, the sheet) back to
   * "not complete" through the normal recompute. The stored object is deleted after the row is cleared.
   */
  async removeItemPhoto(...[instanceId, itemId, organizationId, requesterId, isPrivileged]: Evidence) {
    await this.writableForPhoto({ instanceId, itemId, organizationId, requesterId, isPrivileged });

    const existing = await this.prisma.checklistItemResult.findUnique({
      where: { instanceId_itemId: { instanceId, itemId } },
      select: { photoObjectKey: true, photoFileName: true },
    });
    if (!existing?.photoObjectKey) throw new NotFoundException('No photo attached to this item');

    await this.prisma.checklistItemResult.update({
      where: { instanceId_itemId: { instanceId, itemId } },
      data: { photoObjectKey: null, photoFileName: null, photoMimeType: null, photoSizeBytes: null },
    });
    await this.uploadService.deleteObject(existing.photoObjectKey).catch(() => undefined);

    const updated = await this.recompute.recomputeInstance(instanceId, organizationId);
    await this.auditLog.record({
      organizationId,
      actorId: requesterId,
      action: 'checklist_evidence.removed',
      targetType: 'checklist_instance',
      targetId: instanceId,
      summary: 'Removed a checklist item photo',
      metadata: { itemId },
    });
    return updated;
  }

  async getItemPhotoDownload(...[instanceId, itemId, organizationId, requesterId, isPrivileged]: Evidence) {
    const access = { instanceId, itemId, organizationId, requesterId, isPrivileged };
    const photo = await this.findViewablePhoto(access);
    const expiresIn = 300;
    const url = await this.uploadService.getInlinePresignedUrl(photo.objectKey, photo.mimeType ?? 'image/jpeg', expiresIn);
    await this.auditPhotoAccess(photo, access);
    return { url, expiresIn };
  }

  /** PR 400: the photo bytes read by the server, for the same reason as `getCoverFile`. */
  async getItemPhotoFile(...[instanceId, itemId, organizationId, requesterId, isPrivileged]: Evidence) {
    const access = { instanceId, itemId, organizationId, requesterId, isPrivileged };
    const photo = await this.findViewablePhoto(access);
    const bytes = await this.uploadService.getObjectBytes(photo.objectKey, MAX_BUFFERED_UPLOAD_SIZE_BYTES);
    if (!bytes) throw new NotFoundException('No photo attached to this item');
    await this.auditPhotoAccess(photo, access);
    return { bytes, mimeType: photo.mimeType ?? 'image/jpeg', version: photo.version };
  }

  private async findViewablePhoto({ instanceId, itemId, organizationId, requesterId, isPrivileged }: Access) {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: { userId: true, reviewerId: true },
    });

    if (!instance) {
      throw new NotFoundException('Checklist assignment not found');
    }

    if (instance.userId !== requesterId && !isPrivileged) {
      throw new ForbiddenException('You can only view your own checklist assignment');
    }

    const result = await this.prisma.checklistItemResult.findUnique({
      where: { instanceId_itemId: { instanceId, itemId } },
      select: { id: true, photoObjectKey: true, photoMimeType: true },
    });

    if (!result?.photoObjectKey) {
      throw new NotFoundException('No photo attached to this item');
    }

    return {
      resultId: result.id,
      objectKey: result.photoObjectKey,
      mimeType: result.photoMimeType,
      // The key changes with every replaced photo, so it is the cache version.
      version: result.photoObjectKey,
      instanceUserId: instance.userId,
      reviewerId: instance.reviewerId,
    };
  }

  private async auditPhotoAccess(
    photo: { resultId: string; instanceUserId: string; reviewerId: string | null },
    { instanceId, itemId, organizationId, requesterId, isPrivileged }: Access,
  ) {
    const isOutsideNormalWorkflow = photo.instanceUserId !== requesterId && photo.reviewerId !== requesterId;
    if (isPrivileged && isOutsideNormalWorkflow) {
      await this.auditLog.record({
        organizationId,
        actorId: requesterId,
        action: 'checklist_evidence.accessed',
        targetType: 'checklist_item_result',
        targetId: photo.resultId,
        summary: 'Viewed photo evidence for a checklist assignment outside own review assignment',
        metadata: { instanceId, itemId },
      });
    }
  }
}
