import { Injectable, NotFoundException } from '@nestjs/common';

import { visibleFolderIds, type FolderActor } from '../../common/folder-access.js';
import { PrismaService } from '../../database/prisma.service.js';
import { materialTypeOf } from './material-types.js';

const OPEN_LIST_LIMIT = 500;

const select = {
  id: true, title: true, description: true, kind: true, fileName: true, fileUrl: true, sizeBytes: true, status: true,
  objectKey: true, scanStatus: true, folderId: true,
  course: { select: { id: true, status: true, deletedAt: true } },
  lesson: { select: { status: true, deletedAt: true } },
  links: { select: { course: { select: { id: true, status: true, deletedAt: true } }, lesson: { select: { status: true, deletedAt: true } } } },
} as const;

type CoursePlace = { id: string; status: string; deletedAt: Date | null };
type LessonPlace = { status: string; deletedAt: Date | null } | null;
type Candidate = { folderId: string | null; kind: string; fileUrl: string | null; objectKey: string | null; scanStatus: string | null; course: CoursePlace | null; lesson?: LessonPlace; links: { course: CoursePlace; lesson?: LessonPlace }[] };
export type OpenMaterialsViewer = FolderActor & { organizationId: string };

/** Whether there is something to give: a link has an address, a file has been uploaded and has passed the check. */
function opens(material: Candidate) {
  if (material.kind === 'link') return Boolean(material.fileUrl);
  return Boolean(material.objectKey) && material.scanStatus === 'available';
}

/**
 * Plan 28.12, the owner's choice «Все, кроме закрытых»: every file of the library that is not archived, except a file
 * in a folder closed to the person and a file that lives only in places closed to them (a course narrowed to chosen people or not
 * published, a draft or removed lesson: plan 28.19).
 */
@Injectable()
export class OpenMaterialsService {
  constructor(private readonly prisma: PrismaService) {}

  private async openRows(viewer: OpenMaterialsViewer, hiddenCourseIds: readonly string[], materialId?: string) {
    const [rows, folders] = await Promise.all([
      this.prisma.courseMaterial.findMany({
        where: { organizationId: viewer.organizationId, longreadDocumentId: null, deletedAt: null, status: { not: 'archived' }, ...(materialId ? { id: materialId } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: OPEN_LIST_LIMIT,
        select,
      }),
      this.prisma.libraryFolder.findMany({
        where: { organizationId: viewer.organizationId, scope: 'material', deletedAt: null },
        select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true },
      }),
    ]);
    const folderIds = visibleFolderIds(folders, viewer, { allowLearners: true });
    const hidden = new Set(hiddenCourseIds);
    const courseIsOpen = (course: CoursePlace) => course.status === 'published' && !course.deletedAt && !hidden.has(course.id);
    const lessonIsOpen = (lesson?: LessonPlace) => !lesson || (lesson.status !== 'draft' && !lesson.deletedAt);
    return rows.filter((material) => {
      if (material.folderId && !folderIds.has(material.folderId)) return false;
      const own = material.course ? [{ course: material.course, lesson: material.lesson }] : [];
      const places = [...own, ...material.links];
      return material.scanStatus !== 'rejected' && (places.length === 0 || places.some((place) => courseIsOpen(place.course) && lessonIsOpen(place.lesson)));
    });
  }

  async list(viewer: OpenMaterialsViewer, hiddenCourseIds: readonly string[]) {
    const rows = await this.openRows(viewer, hiddenCourseIds);
    return rows.map((material) => {
      const { id, title, description, kind, fileName, fileUrl, sizeBytes, status } = material;
      return { id, title, description, kind, fileName, fileUrl: kind === 'link' ? fileUrl : null, sizeBytes, status, ready: opens(material), type: materialTypeOf({ kind, fileName }) };
    });
  }

  /** The same rules as the list: an address is given only for a material the person sees there. */
  async find(materialId: string, viewer: OpenMaterialsViewer, hiddenCourseIds: readonly string[]) {
    const [material] = await this.openRows(viewer, hiddenCourseIds, materialId);
    if (!material || !opens(material)) throw new NotFoundException('Material file not found');
    return material;
  }
}
