import { Injectable, NotFoundException } from '@nestjs/common';

import { codedError } from '../../common/coded-error.js';
import { visibleFolderIds } from '../../common/folder-access.js';
import { PrismaService } from '../../database/prisma.service.js';
import { isLearnerOnly, isOrgWideGrant } from '../auth/public.js';
import type { CurrentUser } from '../auth/public.js';
import { materialOpenToReader, placeOpenToReader, type ContentPlace } from './content-access.rules.js';
import { CourseAccessPolicy } from './course-access.policy.js';

export type ContentSubject = 'course' | 'lesson' | 'material';

/** The reason a screen gets. One for «не существует», «чужой» and «закрыт», so a refusal never tells which it was. */
const CONTENT_UNAVAILABLE = 'content_unavailable';

const unavailable = () => new NotFoundException(codedError('NOT_FOUND', CONTENT_UNAVAILABLE, 'This content is not available to you'));

const courseFacts = { select: { id: true, status: true, deletedAt: true } } as const;
const lessonFacts = { select: { status: true, deletedAt: true } } as const;

type CourseRow = { id: string; status: ContentPlace['courseStatus']; deletedAt: Date | null };
type LessonRow = { status: NonNullable<ContentPlace['lessonStatus']>; deletedAt: Date | null } | null;

function place(course: CourseRow, closed: ReadonlySet<string>, lesson: LessonRow = null): ContentPlace {
  return {
    courseStatus: course.status, courseDeleted: course.deletedAt !== null, courseClosed: closed.has(course.id),
    ...(lesson ? { lessonStatus: lesson.status, lessonDeleted: lesson.deletedAt !== null } : {}),
  };
}

/** A learner in this request, including a member of staff in the user portal. */
export const isContentReader = (user: CurrentUser): boolean => isLearnerOnly(user.roles) && !isOrgWideGrant(user);

/**
 * The one place that says whether a reader may read a lesson, a course or a file of it. Staff keep their own rules
 * (roles, «свои курсы» of an instructor, object access): this policy only adds what holds for a person who is a learner
 * in this request, including a member of staff in the user portal.
 */
@Injectable()
export class ContentAccessPolicy {
  constructor(private readonly prisma: PrismaService, private readonly courseAccess: CourseAccessPolicy) {}

  async assertReadable(subject: ContentSubject, id: string, user: CurrentUser): Promise<void> {
    if (!isContentReader(user)) return;
    if (!(await this.readable(subject, id, user))) throw unavailable();
  }

  private async readable(subject: ContentSubject, id: string, user: CurrentUser): Promise<boolean> {
    const closed = new Set(await this.courseAccess.hiddenCourseIds(user));
    const where = { id, organizationId: user.organizationId, deletedAt: null };
    if (subject === 'course') {
      const course = await this.prisma.course.findFirst({ where, ...courseFacts });
      return course !== null && placeOpenToReader(place(course, closed));
    }
    if (subject === 'lesson') {
      const lesson = await this.prisma.lesson.findFirst({ where, select: { status: true, deletedAt: true, course: courseFacts } });
      return lesson !== null && placeOpenToReader(place(lesson.course, closed, lesson));
    }
    return this.materialReadable(id, user, closed);
  }

  private async materialReadable(id: string, user: CurrentUser, closed: ReadonlySet<string>): Promise<boolean> {
    const material = await this.prisma.courseMaterial.findFirst({
      where: { id, organizationId: user.organizationId, deletedAt: null },
      select: { folderId: true, course: courseFacts, lesson: lessonFacts, links: { select: { course: courseFacts, lesson: lessonFacts } } },
    });
    if (!material) return false;
    const places = [
      ...(material.course ? [place(material.course, closed, material.lesson)] : []),
      ...material.links.map((link) => place(link.course, closed, link.lesson)),
    ];
    return materialOpenToReader({ places, folderOpen: places.length > 0 || await this.folderOpen(material.folderId, user) });
  }

  private async folderOpen(folderId: string | null, user: CurrentUser): Promise<boolean> {
    if (!folderId) return true;
    const folders = await this.prisma.libraryFolder.findMany({
      where: { organizationId: user.organizationId, scope: 'material', deletedAt: null },
      select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true },
    });
    return visibleFolderIds(folders, user, { allowLearners: true }).has(folderId);
  }
}
