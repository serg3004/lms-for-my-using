import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { releaseSlugOnDelete } from '../../common/soft-delete-slug.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { LONGREAD_SCHEMA_VERSION } from './longread-blocks.js';
import { longreadSettingsSchema } from './longreads.schemas.js';
import { LongreadsService } from './longreads.service.js';

type Tx = Prisma.TransactionClient;
const newAnchor = () => randomUUID().replace(/-/g, '').slice(0, 12);

/**
 * PR 547: the longread as an entity. Creating one without a course, who may edit it, and plugging it into courses and
 * out of them. The editing itself (draft, publish, versions) goes through the same services as the lesson routes.
 */
@Injectable()
export class LongreadEntityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly longreads: LongreadsService,
    private readonly policy: CourseAccessPolicy,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /**
   * Who may edit: the organization administrator, and an instructor who created the longread or teaches a course it is
   * used in. Everyone else gets "not found", so an id tells nothing about a longread of another course or organization.
   */
  async assertAuthor(longreadId: string, user: CourseScopedUser) {
    await this.longreads.ensureEnabled(user.organizationId);
    const longread = await this.prisma.longread.findFirst({
      where: { id: longreadId, organizationId: user.organizationId, deletedAt: null }, select: { id: true, title: true, createdBy: true },
    });
    if (!longread) throw new NotFoundException('Longread not found');
    if (!this.policy.isInstructorScoped(user) || longread.createdBy === user.id) return longread;
    const taught = await this.prisma.longreadPlacement.findFirst({
      where: { longreadId, organizationId: user.organizationId, deletedAt: null, lesson: { deletedAt: null }, course: this.policy.courseWhere(user) }, select: { id: true },
    });
    if (!taught) throw new NotFoundException('Longread not found');
    return longread;
  }

  /**
   * PR 550: the list of longreads (the folders are the shared library folders of scope `longread`). The administrator sees
   * every longread of the organization; an instructor sees the ones they created or that are used in a course they teach.
   */
  async list(user: CourseScopedUser) {
    await this.longreads.ensureEnabled(user.organizationId);
    const scoped = this.policy.isInstructorScoped(user);
    const rows = await this.prisma.longread.findMany({
      where: {
        organizationId: user.organizationId, deletedAt: null,
        ...(scoped ? { OR: [{ createdBy: user.id }, { placements: { some: { deletedAt: null, lesson: { deletedAt: null }, course: this.policy.courseWhere(user) } } }] } : {}),
      },
      orderBy: [{ title: 'asc' }, { id: 'asc' }], take: 1000,
      select: {
        id: true, title: true, folderId: true, createdBy: true, createdAt: true, updatedAt: true,
        document: { select: { publishedRevisionId: true } },
        placements: { where: { deletedAt: null, lesson: { deletedAt: null }, course: scoped ? this.policy.courseWhere(user) : { deletedAt: null } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { course: { select: { id: true, title: true } } } },
      },
    });
    return rows.map((row) => ({
      id: row.id, title: row.title, folderId: row.folderId, createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt,
      published: row.document?.publishedRevisionId != null, courses: row.placements.map((place) => ({ id: place.course.id, title: place.course.title })),
    }));
  }

  /** A longread that belongs to no course yet: one document with one empty chapter. */
  async create(user: CourseScopedUser, title: string) {
    await this.longreads.ensureEnabled(user.organizationId);
    const created = await this.prisma.$transaction(async (tx: Tx) => {
      const id = randomUUID();
      const longread = await tx.longread.create({
        data: { id, organizationId: user.organizationId, title, slug: `longread-${id.slice(0, 8)}`, createdBy: user.id }, select: { id: true, title: true },
      });
      const document = await tx.longreadDocument.create({
        data: { organizationId: user.organizationId, longreadId: id, schemaVersion: LONGREAD_SCHEMA_VERSION, settings: longreadSettingsSchema.parse({}) }, select: { id: true },
      });
      await tx.longreadChapter.create({ data: { organizationId: user.organizationId, documentId: document.id, order: 0, title: 'Глава 1', anchor: newAnchor() } });
      return longread;
    });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.created', targetType: 'longread', targetId: created.id,
      summary: `Created longread ${created.title}`,
    });
    return created;
  }

  /** What the author sees before editing: the longread and every course it is used in. */
  async get(longreadId: string, user: CourseScopedUser) {
    await this.assertAuthor(longreadId, user);
    const longread = await this.prisma.longread.findFirstOrThrow({
      where: { id: longreadId, organizationId: user.organizationId },
      select: {
        id: true, title: true, createdBy: true, createdAt: true, updatedAt: true,
        document: { select: { draftRevision: true, publishedRevisionId: true } },
        placements: {
          where: { deletedAt: null, lesson: { deletedAt: null }, course: { deletedAt: null } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, courseId: true, lessonId: true, order: true, required: true, readAgain: true, course: { select: { id: true, title: true, organizationId: true } }, lesson: { select: { status: true } } },
        },
      },
    });
    const scoped = this.policy.isInstructorScoped(user);
    const allowed = scoped
      ? new Set((await this.prisma.course.findMany({ where: { id: { in: longread.placements.map(({ courseId }) => courseId) }, ...this.policy.courseWhere(user) }, select: { id: true } })).map(({ id }) => id))
      : null;
    const visible = longread.placements.filter(({ courseId }) => !allowed || allowed.has(courseId));
    return {
      id: longread.id, title: longread.title, createdBy: longread.createdBy, createdAt: longread.createdAt, updatedAt: longread.updatedAt,
      draftRevision: longread.document?.draftRevision ?? null, published: longread.document?.publishedRevisionId != null,
      placements: visible.map((place) => ({ id: place.id, courseId: place.courseId, courseTitle: place.course.title, lessonId: place.lessonId, order: place.order, required: place.required, readAgain: place.readAgain, status: place.lesson.status })),
      otherCourses: longread.placements.length - visible.length,
    };
  }

  async rename(longreadId: string, user: CourseScopedUser, title: string) {
    await this.assertAuthor(longreadId, user);
    await this.prisma.longread.update({ where: { id: longreadId }, data: { title }, select: { id: true } });
    return this.get(longreadId, user);
  }

  /** Uses the longread in a course: a lesson of the course that shows the same document. Progress of other courses is untouched. */
  async attach(longreadId: string, user: CourseScopedUser, input: { courseId: string; required: boolean; readAgain: boolean }) {
    const longread = await this.assertAuthor(longreadId, user);
    await this.policy.assertCourseAccess(input.courseId, user);
    const course = await this.prisma.course.findFirst({ where: { id: input.courseId, organizationId: user.organizationId, deletedAt: null }, select: { id: true } });
    if (!course) throw new NotFoundException('Course not found');
    await this.prisma.$transaction(async (tx: Tx) => {
      const used = await tx.longreadPlacement.findFirst({ where: { longreadId, courseId: input.courseId, deletedAt: null }, select: { id: true } });
      if (used) throw new ConflictException('The longread is already used in this course');
      const document = await tx.longreadDocument.findFirstOrThrow({ where: { longreadId, organizationId: user.organizationId }, select: { publishedRevisionId: true } });
      const last = await tx.lesson.aggregate({ where: { courseId: input.courseId, organizationId: user.organizationId, deletedAt: null }, _max: { order: true } });
      const order = (last._max.order ?? -1) + 1;
      const lesson = await tx.lesson.create({
        data: {
          organizationId: user.organizationId, courseId: input.courseId, title: longread.title, slug: `longread-${longreadId.slice(0, 8)}`,
          type: 'longread', order, status: document.publishedRevisionId ? 'published' : 'draft',
        },
        select: { id: true },
      });
      await tx.longreadPlacement.create({
        data: { organizationId: user.organizationId, longreadId, courseId: input.courseId, lessonId: lesson.id, order, required: input.required, readAgain: input.readAgain },
      });
    });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.attached', targetType: 'longread', targetId: longreadId,
      summary: `Used longread ${longread.title} in a course`, metadata: { courseId: input.courseId },
    });
    return this.get(longreadId, user);
  }

  /**
   * Takes the longread out of a course. The longread stays in the library and nothing the learners did is deleted: their
   * progress and results keep pointing at the lesson, which is only hidden from the course.
   */
  async detach(longreadId: string, placementId: string, user: CourseScopedUser) {
    await this.assertAuthor(longreadId, user);
    const placement = await this.prisma.longreadPlacement.findFirst({
      where: { id: placementId, longreadId, organizationId: user.organizationId, deletedAt: null }, select: { id: true, courseId: true, lessonId: true, lesson: { select: { slug: true } } },
    });
    if (!placement) throw new NotFoundException('Placement not found');
    await this.policy.assertCourseAccess(placement.courseId, user);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.longreadPlacement.update({ where: { id: placement.id }, data: { deletedAt: now }, select: { id: true } }),
      this.prisma.lesson.update({ where: { id: placement.lessonId }, data: { deletedAt: now, slug: releaseSlugOnDelete(placement.lesson.slug, placement.lessonId) }, select: { id: true } }),
    ]);
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.detached', targetType: 'longread', targetId: longreadId,
      summary: 'Took longread out of a course', metadata: { courseId: placement.courseId },
    });
    return this.get(longreadId, user);
  }

  /** The lesson through which a course shows the longread: how learners open it until reading moves onto the longread itself. */
  async lessonInCourse(longreadId: string, courseId: string, organizationId: string) {
    const placement = await this.prisma.longreadPlacement.findFirst({
      where: { longreadId, courseId, organizationId, deletedAt: null, lesson: { deletedAt: null }, longread: { deletedAt: null } }, select: { lessonId: true },
    });
    if (!placement) throw new NotFoundException('Longread not found');
    return placement.lessonId;
  }
}
