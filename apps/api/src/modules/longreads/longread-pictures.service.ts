import { Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { isLongreadImage, UploadService } from '../upload/public.js';
import { documentWhere, type DocRef } from './longread-document-ref.js';

/** The newest pictures shown in the common library. */
export const LIBRARY_PAGE = 60;

/**
 * The pictures shared by the longreads of an organization: the list of those a person may take into another longread, and the
 * bytes of one picture for its author (to crop it in the editor, or to upload it into another longread through the usual checks).
 */
@Injectable()
export class LongreadPicturesService {
  constructor(private readonly prisma: PrismaService, private readonly policy: CourseAccessPolicy, private readonly storage: UploadService) {}

  /** The checked pictures of every longread the person may edit; an instructor's are their own and those of their courses. */
  async library(user: CourseScopedUser) {
    const mine: Prisma.LongreadWhereInput = this.policy.isInstructorScoped(user)
      ? { OR: [{ createdBy: user.id }, { coAuthorIds: { has: user.id } }, { placements: { some: { deletedAt: null, lesson: { deletedAt: null }, course: this.policy.courseWhere(user) } } }] }
      : {};
    const rows = await this.prisma.courseMaterial.findMany({
      where: {
        organizationId: user.organizationId, deletedAt: null, status: 'active', scanStatus: 'available', mimeType: { startsWith: 'image/' },
        longreadDocument: { is: { longread: { is: { organizationId: user.organizationId, deletedAt: null, AND: [mine] } } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: LIBRARY_PAGE,
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, scanStatus: true, longreadDocument: { select: { longread: { select: { id: true, title: true } } } } },
    });
    return rows.flatMap(({ longreadDocument, ...file }) => (longreadDocument?.longread ? [{ ...file, longreadId: longreadDocument.longread.id, longreadTitle: longreadDocument.longread.title }] : []));
  }

  async content(ref: DocRef, fileId: string, organizationId: string) {
    const document = await this.prisma.longreadDocument.findFirst({ where: documentWhere(ref, organizationId), select: { id: true } });
    const file = document && await this.prisma.courseMaterial.findFirst({ where: { id: fileId, organizationId, longreadDocumentId: document.id, deletedAt: null, status: 'active', scanStatus: 'available' } });
    if (!file?.objectKey || !file.sizeBytes || !file.mimeType || !isLongreadImage(file.mimeType)) throw new NotFoundException('Longread file not found');
    const stream = await this.storage.getObjectStream(file.objectKey, file.sizeBytes);
    return new StreamableFile(stream, { type: file.mimeType, length: file.sizeBytes, disposition: 'attachment' });
  }
}
