import { builtInRolesFor, hasPermission, loadEffectivePermissions } from '../auth/public.js';
import { activeEditorLeases, type editorPresenceSchema } from './longread-editor-leases.js';
import type { z } from 'zod';
import { longreadThemeSchema, themeFontFileIds, type LongreadTheme } from '@lms/shared/longread-theme';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { assertLibraryFolder } from '../../common/library-folder-check.js';
import { releaseSlugOnDelete } from '../../common/soft-delete-slug.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { LONGREAD_SCHEMA_VERSION } from './longread-blocks.js';
import { withFreshIds, type TemplateContent } from './longread-template-content.js';
import { longreadSettingsSchema } from './longreads.schemas.js';
import { LongreadsService } from './longreads.service.js';

type Tx = Prisma.TransactionClient;
export type LongreadListQuery = {
  search?: string; status?: 'published' | 'draft'; courseId?: string; excludeCourseId?: string; folderId?: string | null;
  sort?: 'title' | 'updatedAt' | 'createdAt'; order?: 'asc' | 'desc'; page?: number; perPage?: number;
  /** PR 637: the tabs of the library. `archive` shows only the archived longreads, every other value hides them; `mine` and `others` split by the creator. */
  scope?: 'all' | 'mine' | 'others' | 'archive';
};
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
      where: { id: longreadId, organizationId: user.organizationId, deletedAt: null }, select: { id: true, title: true, createdBy: true, coAuthorIds: true },
    });
    if (!longread) throw new NotFoundException('Longread not found');
    if (!this.policy.isInstructorScoped(user) || longread.createdBy === user.id || longread.coAuthorIds.includes(user.id)) return longread;
    const taught = await this.prisma.longreadPlacement.findFirst({
      where: { longreadId, organizationId: user.organizationId, deletedAt: null, lesson: { deletedAt: null }, course: this.policy.courseWhere(user) }, select: { id: true },
    });
    if (!taught) throw new NotFoundException('Longread not found');
    return longread;
  }

  /**
   * PR 550, 551: the list of longreads (the folders are the shared library folders of scope `longread`). The administrator
   * sees every longread of the organization; an instructor sees the ones they created or that are used in a course they
   * teach. One answer carries the page, the total and the counts by state (for the filters that are not the state itself),
   * so the page never asks twice.
   */
  /** PR 637: moves a longread to the archive and back. The longread, its files and what people did stay; only the list changes. */
  async setArchived(user: CourseScopedUser, longreadId: string, archived: boolean) {
    const longread = await this.assertAuthor(longreadId, user);
    await this.prisma.longread.update({ where: { id: longreadId }, data: { archivedAt: archived ? new Date() : null } });
    await this.auditLog.record({ organizationId: user.organizationId, actorId: user.id, action: archived ? 'longread.archived' : 'longread.restored', targetType: 'longread', targetId: longreadId, summary: `${archived ? 'Archived' : 'Restored'} longread ${longread.title}` });
    return { id: longreadId, archived };
  }

  async list(user: CourseScopedUser, query: LongreadListQuery = {}) {
    await this.longreads.ensureEnabled(user.organizationId);
    const scoped = this.policy.isInstructorScoped(user);
    const used = (courseId?: string) => ({ deletedAt: null, lesson: { deletedAt: null }, course: scoped ? { ...this.policy.courseWhere(user), ...(courseId ? { id: courseId } : {}) } : { deletedAt: null, ...(courseId ? { id: courseId } : {}) } });
    const and: Prisma.LongreadWhereInput[] = [];
    if (scoped) and.push({ OR: [{ createdBy: user.id }, { coAuthorIds: { has: user.id } }, { placements: { some: used() } }] });
    const search = query.search?.trim();
    if (search) and.push({ title: { contains: search, mode: 'insensitive' } });
    if (query.courseId) and.push({ placements: { some: used(query.courseId) } });
    if (query.excludeCourseId) and.push({ placements: { none: { courseId: query.excludeCourseId, deletedAt: null, lesson: { deletedAt: null } } } });
    if (query.folderId !== undefined) and.push({ folderId: query.folderId });
    and.push(query.scope === 'archive' ? { archivedAt: { not: null } } : { archivedAt: null });
    if (query.scope === 'mine') and.push({ createdBy: user.id });
    if (query.scope === 'others') and.push({ OR: [{ createdBy: null }, { createdBy: { not: user.id } }] });
    const base: Prisma.LongreadWhereInput = { organizationId: user.organizationId, deletedAt: null, id: { notIn: await this.policy.hiddenObjectIds(user, 'longread') }, AND: and };
    const publishedWhere: Prisma.LongreadWhereInput = { document: { is: { publishedRevisionId: { not: null } } } };
    const draftWhere: Prisma.LongreadWhereInput = { NOT: publishedWhere };
    const where: Prisma.LongreadWhereInput = query.status === 'published' ? { ...base, AND: [...and, publishedWhere] } : query.status === 'draft' ? { ...base, AND: [...and, draftWhere] } : base;
    const page = query.page ?? 1, perPage = query.perPage ?? 50;
    const direction = query.order ?? (query.sort === 'updatedAt' || query.sort === 'createdAt' ? 'desc' : 'asc');
    const primary: Prisma.LongreadOrderByWithRelationInput = query.sort === 'updatedAt' ? { updatedAt: direction } : query.sort === 'createdAt' ? { createdAt: direction } : { title: direction };
    const orderBy: Prisma.LongreadOrderByWithRelationInput[] = [primary, { id: 'asc' }];
    const [rows, total, published, all] = await Promise.all([
      this.prisma.longread.findMany({
        where, orderBy, skip: (page - 1) * perPage, take: perPage,
        select: {
          id: true, title: true, folderId: true, createdBy: true, createdAt: true, updatedAt: true, archivedAt: true,
          document: { select: { publishedRevisionId: true, lastRevisionNumber: true } },
          placements: { where: used(), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { lessonId: true, course: { select: { id: true, title: true } } } },
        },
      }),
      this.prisma.longread.count({ where }),
      this.prisma.longread.count({ where: { ...base, AND: [...and, publishedWhere] } }),
      this.prisma.longread.count({ where: base }),
    ]);
    // PR 637: readers and finishers per longread: its own reading plus the progress in the courses where it is used (one grouped query each).
    const ids = rows.map((row) => row.id), lessonIds = rows.flatMap((row) => row.placements.map((place) => place.lessonId));
    const [standalone, inCourses] = await Promise.all([
      ids.length ? this.prisma.longreadReading.groupBy({ by: ['longreadId', 'status'], where: { organizationId: user.organizationId, longreadId: { in: ids }, user: { deletedAt: null } }, _count: { _all: true } }) : [],
      lessonIds.length ? this.prisma.progress.groupBy({ by: ['lessonId', 'status'], where: { organizationId: user.organizationId, deletedAt: null, lessonId: { in: lessonIds }, user: { deletedAt: null } }, _count: { _all: true } }) : [],
    ]);
    const stats = (row: (typeof rows)[number]) => {
      let readers = 0, completed = 0;
      for (const item of standalone) if (item.longreadId === row.id) { readers += item._count._all; if (item.status === 'completed') completed += item._count._all; }
      const lessons = new Set(row.placements.map((place) => place.lessonId));
      for (const item of inCourses) if (item.lessonId && lessons.has(item.lessonId)) { readers += item._count._all; if (item.status === 'completed') completed += item._count._all; }
      return { readers, completed };
    };
    return {
      items: rows.map((row) => ({
        id: row.id, title: row.title, folderId: row.folderId, createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt,
        published: row.document?.publishedRevisionId != null, courses: row.placements.map((place) => ({ id: place.course.id, title: place.course.title })),
        archived: row.archivedAt != null, version: row.document?.lastRevisionNumber ?? 0, ...stats(row),
      })),
      total, page, perPage, counts: { all, published, draft: all - published },
    };
  }

  /** PR 557: the look new longreads start with (null = the plain look). A stored value that no longer passes the rules is ignored. */
  async defaultTheme(organizationId: string): Promise<LongreadTheme | null> {
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { longreadDefaultTheme: true } });
    const parsed = longreadThemeSchema.safeParse(organization?.longreadDefaultTheme ?? undefined);
    return organization?.longreadDefaultTheme && parsed.success ? parsed.data : null;
  }

  /** Only an administrator sets it. A custom font belongs to one longread's files, so the default holds presets only. */
  async saveDefaultTheme(user: CourseScopedUser, input: unknown) {
    const theme = longreadThemeSchema.parse(input);
    if (themeFontFileIds(theme).length) throw new BadRequestException('A custom font cannot be the default: choose a ready font');
    await this.prisma.organization.update({ where: { id: user.organizationId }, data: { longreadDefaultTheme: theme } });
    await this.auditLog.record({ organizationId: user.organizationId, actorId: user.id, action: 'longread.default_theme_changed', targetType: 'organization', targetId: user.organizationId, summary: 'Changed the default longread theme' });
    return { theme };
  }

  /**
   * A longread that belongs to no course yet: one document with one empty chapter, or, with a template (PR 598), the chapters, blocks and
   * settings of the template. The new longread keeps no link to the template: changing one never changes the other.
   */
  async create(user: CourseScopedUser, title: string, folderId: string | null = null, template: TemplateContent | null = null) {
    await this.longreads.ensureEnabled(user.organizationId);
    // Folders are managed by administrators; a longread of an instructor is created at the root level.
    if (folderId && this.policy.isInstructorScoped(user)) throw new ForbiddenException('Not allowed');
    await assertLibraryFolder(this.prisma, user.organizationId, 'longread', folderId);
    const theme = await this.defaultTheme(user.organizationId);
    const created = await this.prisma.$transaction(async (tx: Tx) => {
      const id = randomUUID();
      const longread = await tx.longread.create({
        data: { id, organizationId: user.organizationId, title, slug: `longread-${id.slice(0, 8)}`, createdBy: user.id, folderId }, select: { id: true, title: true },
      });
      const settings = template ? { ...template.settings, ...(template.settings.theme ? {} : theme ? { theme } : {}) } : theme ? { theme } : {};
      const document = await tx.longreadDocument.create({
        data: { organizationId: user.organizationId, longreadId: id, schemaVersion: LONGREAD_SCHEMA_VERSION, settings: longreadSettingsSchema.parse(settings) }, select: { id: true },
      });
      if (!template) {
        await tx.longreadChapter.create({ data: { organizationId: user.organizationId, documentId: document.id, order: 0, title: 'Глава 1', anchor: newAnchor() } });
        return longread;
      }
      const chapters = withFreshIds(template.chapters, randomUUID).map((chapter) => ({ ...chapter, id: randomUUID(), anchor: newAnchor() }));
      await tx.longreadChapter.createMany({ data: chapters.map(({ id, title, anchor, hidden, background }, order) => ({
        id, title, anchor, hidden, background: background ?? null, documentId: document.id, organizationId: user.organizationId, order,
      })) });
      const blocks = chapters.flatMap((chapter) => chapter.blocks.map(({ content, settings: blockSettings, title: blockTitle, hidden, type, schemaVersion }, order) => ({
        type, schemaVersion, hidden, title: blockTitle ?? null, content: content as Prisma.InputJsonObject,
        ...(blockSettings ? { settings: blockSettings as Prisma.InputJsonObject } : {}), chapterId: chapter.id, organizationId: user.organizationId, order,
      })));
      if (blocks.length) await tx.longreadBlock.createMany({ data: blocks });
      return longread;
    });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.created', targetType: 'longread', targetId: created.id,
      summary: `Created longread ${created.title}`,
    });
    return created;
  }

  async editorPresence(id: string, user: CourseScopedUser, { sessionId, target }: z.output<typeof editorPresenceSchema>) {
    await this.assertAuthor(id, user);
    const scope = { longreadId: id, organizationId: user.organizationId };
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM longread_documents WHERE longread_id = ${id}::uuid AND organization_id = ${user.organizationId}::uuid FOR UPDATE`;
      const document = await tx.longreadDocument.findFirstOrThrow({ where: scope, select: { id: true, draftRevision: true, editorLeases: true } });
      const now = Date.now();
      const previous = activeEditorLeases(document.editorLeases, now);
      const own = previous.find((lease) => lease.sessionId === sessionId && lease.userId === user.id);
      const leases = previous.filter((lease) => lease.sessionId !== sessionId || lease.userId !== user.id);
      if (own && target?.id === own.id && target.kind === own.kind && own.expiresAt - now > 60_000) {
        leases.push(own);
      } else if (target && !leases.some((lease) => lease.id === target.id && lease.kind === target.kind && lease.userId !== user.id)) {
        const exists = target.kind === 'chapter'
          ? await tx.longreadChapter.count({ where: { id: target.id, documentId: document.id } })
          : await tx.longreadBlock.count({ where: { id: target.id, chapter: { documentId: document.id } } });
        if (exists) {
          const author = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { firstName: true, lastName: true } });
          leases.push({ ...target, userId: user.id, sessionId, name: [author.lastName, author.firstName].filter(Boolean).join(' '), expiresAt: now + 120_000 });
        }
      }
      if (leases.length !== previous.length || leases.some((lease) => !previous.includes(lease))) {
        // A session can hold one target. Discard expired leases whenever the map is written.
        await tx.longreadDocument.update({ where: { id: document.id }, data: { editorLeases: Object.fromEntries(leases.map((lease) => [`${lease.userId}:${lease.sessionId}`, lease])) } });
      }
      return { revision: document.draftRevision, locks: leases.filter((lease) => lease.userId !== user.id).map(({ kind, id, name, expiresAt }) => ({ kind, id, name, expiresAt })) };
    });
  }

  async collaborators(id: string, actor: CourseScopedUser, search: string) {
    const longread = await this.assertAuthor(id, actor);
    const canInvite = this.canInvite(longread, actor);
    const rows = await this.prisma.auditLog.findMany({
      where: { organizationId: actor.organizationId, targetType: 'longread', targetId: id, action: { in: ['longread.updated', 'longread.version_restored'] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50,
      select: { id: true, actorId: true, createdAt: true },
    });
    const people = await this.prisma.user.findMany({
      where: { organizationId: actor.organizationId, id: { in: rows.flatMap(({ actorId }) => actorId ? [actorId] : []) } },
      select: { id: true, firstName: true, lastName: true },
    });
    const candidates = canInvite ? await this.prisma.user.findMany({
      where: {
        organizationId: actor.organizationId, status: 'active', deletedAt: null,
        id: { notIn: [...longread.coAuthorIds, actor.id, ...(longread.createdBy ? [longread.createdBy] : [])] },
        AND: search.split(/\s+/).map((part) => ({ OR: [
          { firstName: { contains: part, mode: 'insensitive' } }, { lastName: { contains: part, mode: 'insensitive' } },
        ] })),
        OR: [
          { memberships: { some: { organizationId: actor.organizationId, role: { in: [...builtInRolesFor('longread.edit')] } } } },
          { organization: { customRolesEnabled: true }, customRoleAssignments: { some: {
            organizationId: actor.organizationId, state: 'active', role: { state: 'active', permissions: { some: { action: 'longread.edit' } } },
          } } },
        ],
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }], take: 30,
      select: { id: true, firstName: true, lastName: true },
    }) : [];
    const name = ({ firstName, lastName }: { firstName: string; lastName: string }) => [lastName, firstName].filter(Boolean).join(' ');
    const names = new Map(people.map((person) => [person.id, name(person)]));
    return {
      canInvite,
      candidates: candidates.map((person) => ({ id: person.id, name: name(person) })),
      history: rows.map(({ id: eventId, actorId, createdAt }) => ({ id: eventId, name: actorId ? names.get(actorId) ?? null : null, createdAt })),
    };
  }

  async inviteCollaborator(id: string, actor: CourseScopedUser, userId: string) {
    const longread = await this.assertAuthor(id, actor);
    if (!this.canInvite(longread, actor)) throw new ForbiddenException('Only the owner or administrator can invite a collaborator');
    const person = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: actor.organizationId, status: 'active', deletedAt: null }, select: { id: true },
    });
    if (!person || !hasPermission(await loadEffectivePermissions(this.prisma, actor.organizationId, userId), 'longread.edit')) {
      throw new NotFoundException('Eligible editor not found');
    }
    await this.prisma.longread.updateMany({
      where: { id, organizationId: actor.organizationId, deletedAt: null, NOT: { coAuthorIds: { has: userId } } },
      data: { coAuthorIds: { push: userId } },
    });
    return { invited: true };
  }

  private canInvite(longread: { createdBy: string | null }, actor: CourseScopedUser) {
    return actor.roles.includes('admin') || longread.createdBy === actor.id;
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

  /**
   * PR 593: deletes a longread of the list. It is hidden everywhere (list, readers, "my materials", the link stops working) and the rows stay, so nothing
   * learners did is lost. A longread still used in a course is not deleted: take it out of the course first, so no course is left with a hole. Only the
   * administrator and the creator may delete.
   */
  async remove(longreadId: string, user: CourseScopedUser) {
    const longread = await this.assertAuthor(longreadId, user);
    if (this.policy.isInstructorScoped(user) && longread.createdBy !== user.id) throw new ForbiddenException('Not allowed');
    const used = await this.prisma.longreadPlacement.findMany({
      where: { longreadId, organizationId: user.organizationId, deletedAt: null, lesson: { deletedAt: null }, course: { deletedAt: null } }, select: { course: { select: { title: true } } }, take: 5,
    });
    if (used.length) throw new ConflictException({ message: 'Longread is used in a course', code: 'longread_in_use', courses: used.map(({ course }) => course.title) });
    const now = new Date();
    await this.prisma.longread.update({ where: { id: longreadId }, data: { deletedAt: now, standaloneTokenHash: null }, select: { id: true } });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.deleted', targetType: 'longread', targetId: longreadId,
      summary: `Deleted longread ${longread.title}`,
    });
    return { id: longreadId };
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
