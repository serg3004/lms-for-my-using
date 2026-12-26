import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, UploadService } from '../upload/public.js';
import { reviewerScope } from './work-scope.js';
import { WORK_KINDS, type AcceptWorkInput, type ReturnWorkInput, type SubmitWorkInput } from './work-submissions.schemas.js';

const listLimit = 200;

const workSelect = {
  id: true, courseId: true, lessonId: true, userId: true, kind: true, text: true, fileName: true, fileMimeType: true,
  status: true, score: true, comment: true, submittedAt: true, reviewedAt: true, createdAt: true,
  course: { select: { title: true } },
  lesson: { select: { title: true } },
  user: { select: { id: true, firstName: true, lastName: true, email: true } },
} satisfies Prisma.WorkSubmissionSelect;

export type StoredWorkFile = { objectKey: string; fileName: string; mimeType: string };

/** Stage 28.5: practical work of lessons — sent by a learner, accepted or returned by a reviewer. */
@Injectable()
export class WorkSubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope,
    private readonly courseAccess: CourseAccessPolicy,
    private readonly uploadService: UploadService,
  ) {}

  async list(actor: CurrentUser, status: 'pending' | 'reviewed') {
    const hidden = await this.courseAccess.hiddenCourseIds(actor);
    const where: Prisma.WorkSubmissionWhereInput = {
      AND: [reviewerScope(actor, this.teamScope), { status: status === 'pending' ? 'new' : { in: ['accepted', 'returned'] } }, hidden.length > 0 ? { courseId: { notIn: hidden } } : {}],
    };
    const [items, total] = await Promise.all([
      this.prisma.workSubmission.findMany({ where, select: workSelect, orderBy: status === 'pending' ? [{ createdAt: 'asc' }, { id: 'asc' }] : [{ reviewedAt: 'desc' }, { id: 'asc' }], take: listLimit }),
      this.prisma.workSubmission.count({ where }),
    ]);
    return { items, total };
  }

  /** The person's own latest work of a lesson (null when nothing has been sent yet). */
  async mine(actor: CurrentUser, lessonId: string) {
    const item = await this.prisma.workSubmission.findFirst({
      where: { organizationId: actor.organizationId, userId: actor.id, lessonId },
      select: workSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return { item };
  }

  /** The lesson a work may be sent for; refuses a second work while one waits or after one has been accepted. */
  async assertMaySubmit(actor: CurrentUser, lessonId: string) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, organizationId: actor.organizationId, deletedAt: null, status: 'published', type: { in: [...WORK_KINDS] }, course: { deletedAt: null, status: 'published' } },
      select: { id: true, type: true, courseId: true, title: true, course: { select: { title: true } } },
    });
    if (!lesson) throw new NotFoundException('Lesson not found');
    await this.courseAccess.assertLessonObjectAccess(lesson.id, actor);
    const open = await this.prisma.workSubmission.findFirst({
      where: { organizationId: actor.organizationId, userId: actor.id, lessonId, status: { in: ['new', 'accepted'] } },
      select: { status: true },
    });
    if (open) throw new ConflictException(open.status === 'new' ? 'The work is already waiting for review' : 'The work has already been accepted');
    return lesson;
  }

  async submit(actor: CurrentUser, input: SubmitWorkInput, file: StoredWorkFile | null) {
    const lesson = await this.assertMaySubmit(actor, input.lessonId);
    const recipients = await this.reviewersOf(actor, lesson.courseId);
    return this.prisma.$transaction(async (tx) => {
      const work = await tx.workSubmission.create({
        data: {
          organizationId: actor.organizationId, courseId: lesson.courseId, lessonId: lesson.id, userId: actor.id, kind: lesson.type,
          text: input.text || null, fileKey: file?.objectKey ?? null, fileName: file?.fileName ?? null, fileMimeType: file?.mimeType ?? null,
        },
        select: workSelect,
      });
      if (recipients.length > 0) {
        const learnerName = `${work.user.firstName} ${work.user.lastName}`.trim() || work.user.email;
        await tx.notification.createMany({
          data: recipients.map((userId) => ({ organizationId: actor.organizationId, userId, type: 'work_submitted', data: { learnerName, courseTitle: lesson.course.title }, link: '/admin/reviews' })),
        });
      }
      return work;
    });
  }

  /** Who is told about a new work: the instructors of the course and the managers of the learner's teams. */
  private async reviewersOf(actor: CurrentUser, courseId: string) {
    const organizationId = actor.organizationId;
    const [instructors, teams] = await Promise.all([
      this.prisma.courseInstructor.findMany({ where: { organizationId, courseId, deletedAt: null, instructor: { status: 'active', deletedAt: null } }, select: { instructorId: true } }),
      this.prisma.managerGroup.findMany({
        where: { organizationId, deletedAt: null, manager: { status: 'active', deletedAt: null }, group: { status: 'active', deletedAt: null, members: { some: { organizationId, userId: actor.id, deletedAt: null } } } },
        select: { managerId: true },
      }),
    ]);
    return [...new Set([...instructors.map((row) => row.instructorId), ...teams.map((row) => row.managerId)])].filter((id) => id !== actor.id);
  }

  async accept(actor: CurrentUser, id: string, input: AcceptWorkInput) {
    return this.decide(actor, id, 'accepted', { score: input.score, comment: input.comment || null });
  }

  async sendBack(actor: CurrentUser, id: string, input: ReturnWorkInput) {
    return this.decide(actor, id, 'returned', { score: input.score ?? null, comment: input.comment || null });
  }

  private async decide(actor: CurrentUser, id: string, status: 'accepted' | 'returned', verdict: { score: number | null; comment: string | null }) {
    const work = await this.findForReviewer(actor, id);
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.workSubmission.updateMany({
        where: { id, organizationId: actor.organizationId, status: 'new' },
        data: { status, ...verdict, reviewedById: actor.id, reviewedAt: new Date() },
      });
      if (!claimed.count) throw new ConflictException('The work has already been reviewed');
      if (status === 'accepted' && work.lessonId) await completeLesson(tx, { organizationId: actor.organizationId, courseId: work.courseId, lessonId: work.lessonId, userId: work.userId }, verdict.score);
      await tx.notification.create({
        data: {
          organizationId: actor.organizationId, userId: work.userId, type: status === 'accepted' ? 'work_accepted' : 'work_returned',
          data: { courseTitle: work.course.title }, link: work.lessonId ? `/learn/lessons/${work.lessonId}` : '/learn/courses',
        },
      });
      return tx.workSubmission.findUniqueOrThrow({ where: { id }, select: workSelect });
    });
  }

  private async findForReviewer(actor: CurrentUser, id: string) {
    const hidden = await this.courseAccess.hiddenCourseIds(actor);
    const work = await this.prisma.workSubmission.findFirst({
      where: { AND: [reviewerScope(actor, this.teamScope), { id }, hidden.length > 0 ? { courseId: { notIn: hidden } } : {}] },
      select: { courseId: true, lessonId: true, userId: true, course: { select: { title: true } } },
    });
    if (!work) throw new NotFoundException('Work not found');
    return work;
  }

  /** The attached file, for its author and for those who may review the work. */
  async file(actor: CurrentUser, id: string) {
    const own = await this.prisma.workSubmission.findFirst({ where: { id, organizationId: actor.organizationId, userId: actor.id }, select: { id: true } });
    if (!own) await this.findForReviewer(actor, id);
    const work = await this.prisma.workSubmission.findFirst({ where: { id, organizationId: actor.organizationId }, select: { fileKey: true, fileName: true, fileMimeType: true } });
    if (!work?.fileKey) throw new NotFoundException('The work has no file');
    const bytes = await this.uploadService.getObjectBytes(work.fileKey, MAX_BUFFERED_UPLOAD_SIZE_BYTES);
    if (!bytes) throw new NotFoundException('The work has no file');
    return { bytes, fileName: work.fileName ?? 'work', mimeType: work.fileMimeType ?? 'application/octet-stream' };
  }
}

/** An accepted work finishes the lesson; a score the learner already has is kept when the reviewer gives none. */
async function completeLesson(tx: Prisma.TransactionClient, key: { organizationId: string; courseId: string; lessonId: string; userId: string }, score: number | null) {
  const data = { status: 'completed' as const, completedAt: new Date(), deletedAt: null, ...(score === null ? {} : { score }) };
  await tx.progress.upsert({
    where: { courseId_lessonId_userId: { courseId: key.courseId, lessonId: key.lessonId, userId: key.userId } },
    create: { ...key, ...data },
    update: data,
  });
}
