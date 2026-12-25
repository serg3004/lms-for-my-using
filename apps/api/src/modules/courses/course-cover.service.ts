import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService } from '../upload/public.js';

type UploadedCover = { objectKey: string; mimeType: string };

/** Stage 28.4: the own picture of a course card. The storage key stays private; the API shows only `coverUpdatedAt`. */
@Injectable()
export class CourseCoverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** Keeps the new picture as the only one of the course and removes the previous object from storage. */
  async replaceCover(courseId: string, organizationId: string, actorId: string, uploaded: UploadedCover) {
    const course = await this.prisma.course.findFirst({ where: { id: courseId, organizationId, deletedAt: null }, select: { id: true, title: true, coverObjectKey: true } });
    if (!course) throw new NotFoundException('Course not found');
    const updated = await this.prisma.course.update({
      where: { id: courseId, organizationId },
      data: { coverObjectKey: uploaded.objectKey, coverMimeType: uploaded.mimeType, coverUpdatedAt: new Date() },
      select: { id: true, coverUpdatedAt: true },
    });
    if (course.coverObjectKey) await this.uploadService.deleteObject(course.coverObjectKey).catch(() => undefined);
    await this.auditLog.record({ organizationId, actorId, action: 'course.updated', targetType: 'course', targetId: courseId, summary: `Updated the picture of course ${course.title}`, metadata: { fields: ['cover'] } });
    return updated;
  }

  async removeCover(courseId: string, organizationId: string, actorId: string) {
    const course = await this.prisma.course.findFirst({ where: { id: courseId, organizationId, deletedAt: null }, select: { id: true, title: true, coverObjectKey: true } });
    if (!course) throw new NotFoundException('Course not found');
    if (!course.coverObjectKey) return { id: courseId, coverUpdatedAt: null };
    await this.prisma.course.update({ where: { id: courseId, organizationId }, data: { coverObjectKey: null, coverMimeType: null, coverUpdatedAt: null } });
    await this.uploadService.deleteObject(course.coverObjectKey).catch(() => undefined);
    await this.auditLog.record({ organizationId, actorId, action: 'course.updated', targetType: 'course', targetId: courseId, summary: `Removed the picture of course ${course.title}`, metadata: { fields: ['cover'] } });
    return { id: courseId, coverUpdatedAt: null };
  }

  /** The picture bytes, read by the server (the browser never talks to the storage). A learner never sees the picture of a draft. */
  async getCoverFile(courseId: string, organizationId: string, hideDrafts: boolean) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId, deletedAt: null, ...(hideDrafts ? { status: { not: 'draft' as const } } : {}) },
      select: { coverObjectKey: true, coverMimeType: true, coverUpdatedAt: true },
    });
    if (!course?.coverObjectKey) throw new NotFoundException('No picture for this course');
    const bytes = await this.uploadService.getObjectBytes(course.coverObjectKey, MAX_BUFFERED_UPLOAD_SIZE_BYTES);
    if (!bytes) throw new NotFoundException('No picture for this course');
    return { bytes, mimeType: course.coverMimeType ?? 'image/png', version: course.coverUpdatedAt?.getTime() ?? 0 };
  }
}
