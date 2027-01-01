import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService } from '../upload/public.js';
import type { ChecklistSheetAccess } from './checklist-sheet-access.js';

/** The cover picture of a sheet. */
export class ChecklistCover {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly auditLog: AuditLogService,
    private readonly access: ChecklistSheetAccess,
  ) {}

  /**
   * PR 355: stores the uploaded cover as the checklist's only cover. The previous object is removed
   * best-effort afterwards: a failed delete leaves an orphan in storage, never a broken checklist.
   */
  async replaceCover(
    checklistId: string,
    organizationId: string,
    actorId: string,
    uploaded: { objectKey: string; mimeType: string },
  ) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: { id: true, title: true, coverObjectKey: true },
    });
    if (!checklist) {
      throw new NotFoundException('Checklist not found');
    }

    const updated = await this.prisma.checklist.update({
      where: { id: checklistId },
      data: { coverObjectKey: uploaded.objectKey, coverMimeType: uploaded.mimeType, coverUpdatedAt: new Date() },
      select: { id: true, coverUpdatedAt: true },
    });
    if (checklist.coverObjectKey) {
      await this.uploadService.deleteObject(checklist.coverObjectKey).catch(() => undefined);
    }
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist.cover_updated',
      targetType: 'checklist',
      targetId: checklistId,
      summary: `Updated cover of checklist ${checklist.title}`,
    });
    return updated;
  }

  async removeCover(checklistId: string, organizationId: string, actorId: string) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: { id: true, title: true, coverObjectKey: true },
    });
    if (!checklist) {
      throw new NotFoundException('Checklist not found');
    }
    if (!checklist.coverObjectKey) {
      return { id: checklistId, coverUpdatedAt: null };
    }

    await this.prisma.checklist.update({
      where: { id: checklistId },
      data: { coverObjectKey: null, coverMimeType: null, coverUpdatedAt: null },
    });
    await this.uploadService.deleteObject(checklist.coverObjectKey).catch(() => undefined);
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist.cover_removed',
      targetType: 'checklist',
      targetId: checklistId,
      summary: `Removed cover of checklist ${checklist.title}`,
    });
    return { id: checklistId, coverUpdatedAt: null };
  }

  /**
   * PR 355: short-lived signed URL for the cover. Staff see any checklist of their organization; a
   * learner only sees the cover of a published free checklist or of one assigned to them, so a
   * draft cover or another tenant's cover is a plain 404.
   */
  async getCoverDownload(checklistId: string, organizationId: string, userId: string, isPrivileged: boolean) {
    const checklist = await this.access.findVisibleCover(checklistId, organizationId, userId, isPrivileged);
    const expiresIn = 300;
    const url = await this.uploadService.getInlinePresignedUrl(
      checklist.coverObjectKey,
      checklist.coverMimeType ?? 'image/png',
      expiresIn,
    );
    return { url, expiresIn };
  }

  /**
   * PR 400: the cover bytes themselves, read by the server. The browser never talks to the storage
   * (the page security policy allows only its own origin and `blob:` images), so this works with any
   * storage address. Same visibility rules as the signed URL; `coverUpdatedAt` is the cache key.
   */
  async getCoverFile(checklistId: string, organizationId: string, userId: string, isPrivileged: boolean) {
    const checklist = await this.access.findVisibleCover(checklistId, organizationId, userId, isPrivileged);
    const bytes = await this.uploadService.getObjectBytes(checklist.coverObjectKey, MAX_BUFFERED_UPLOAD_SIZE_BYTES);
    if (!bytes) throw new NotFoundException('No cover for this checklist');
    return { bytes, mimeType: checklist.coverMimeType ?? 'image/png', version: checklist.coverUpdatedAt?.getTime() ?? 0 };
  }
}
