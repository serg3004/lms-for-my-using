import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { UploadService, validateUploadFile } from '../upload/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { CHECKLIST_TASKS_LINK } from './checklist-task-rules.js';

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const LIMIT = 200;

const person = { select: { firstName: true, lastName: true } } as const;
const taskSelect = {
  id: true, instanceId: true, itemId: true, title: true, note: true, assigneeId: true, createdById: true, dueAt: true, status: true,
  resolution: true, photoObjectKey: true, resolvedAt: true, reviewComment: true, createdAt: true,
  assignee: person, instance: { select: { checklist: { select: { title: true } } } },
} as const;
type TaskRow = Prisma.ChecklistTaskGetPayload<{ select: typeof taskSelect }>;

/** Plan 28.11 (6): the tasks of failed criteria. The assignee does the task and reports; a reviewer accepts it or sends it back. */
@Injectable()
export class ChecklistTasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly reviewAccess: ChecklistReviewAccessService,
  ) {}

  /** An administrator sees all; everyone sees their own and the ones from checks they made; a manager also their people's. */
  private async visibleTo(user: CurrentUser): Promise<Prisma.ChecklistTaskWhereInput> {
    if (user.roles.includes('admin')) return { organizationId: user.organizationId };
    const own: Prisma.ChecklistTaskWhereInput[] = [{ assigneeId: user.id }, { createdById: user.id }];
    if (user.roles.includes('manager')) own.push({ assignee: await this.reviewAccess.participantLearnerScope(user) });
    return { organizationId: user.organizationId, OR: own };
  }

  /** Who may accept it: whoever made the check, a manager of the assignee or an administrator, but not the assignee alone. */
  private mayReview(user: CurrentUser, task: { assigneeId: string; createdById: string }) {
    if (user.roles.includes('admin')) return true;
    return task.assigneeId !== user.id && (task.createdById === user.id || user.roles.includes('manager'));
  }

  private present(user: CurrentUser, task: TaskRow) {
    const { photoObjectKey, assignee, instance, ...rest } = task;
    return {
      ...rest,
      assigneeName: `${assignee.firstName} ${assignee.lastName}`.trim(),
      checklistTitle: instance.checklist.title,
      hasPhoto: photoObjectKey !== null,
      canResolve: task.status === 'open' && task.assigneeId === user.id,
      canReview: task.status === 'done' && this.mayReview(user, task),
    };
  }

  async list(user: CurrentUser) {
    const tasks = await this.prisma.checklistTask.findMany({
      // «accepted» sorts first by name, so the finished ones are moved to the end below.
      where: await this.visibleTo(user), orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: LIMIT, select: taskSelect,
    });
    return [...tasks.filter((task) => task.status !== 'accepted'), ...tasks.filter((task) => task.status === 'accepted')].map((task) => this.present(user, task));
  }

  private async load(user: CurrentUser, taskId: string) {
    const task = await this.prisma.checklistTask.findFirst({ where: { AND: [await this.visibleTo(user), { id: taskId }] }, select: taskSelect });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private async loadMine(user: CurrentUser, taskId: string) {
    const task = await this.load(user, taskId);
    if (task.assigneeId !== user.id) throw new ForbiddenException('Only the assignee can report on this task');
    if (task.status !== 'open') throw new ConflictException('This task is already reported');
    return task;
  }

  /** Moves the task on only from the status that was read, and tells the other side. */
  private async move(user: CurrentUser, task: TaskRow, data: Prisma.ChecklistTaskUncheckedUpdateManyInput, tell: { userId: string; type: string }) {
    const moved = await this.prisma.checklistTask.updateMany({ where: { id: task.id, organizationId: user.organizationId, status: task.status }, data });
    if (moved.count !== 1) throw new ConflictException('The task was changed in the meantime, reload it');
    if (tell.userId !== user.id) {
      await this.prisma.notification.create({ data: { organizationId: user.organizationId, userId: tell.userId, type: tell.type, link: CHECKLIST_TASKS_LINK, data: { taskId: task.id } } });
    }
    return this.present(user, await this.load(user, task.id));
  }

  async resolve(user: CurrentUser, taskId: string, resolution: string) {
    const task = await this.loadMine(user, taskId);
    return this.move(user, task, { status: 'done', resolution: resolution || null, resolvedAt: new Date(), reviewComment: null }, { userId: task.createdById, type: 'checklist_task_done' });
  }

  async review(user: CurrentUser, taskId: string, input: { accept: boolean; comment?: string }) {
    const task = await this.load(user, taskId);
    if (!this.mayReview(user, task)) throw new ForbiddenException('You cannot review this task');
    if (task.status !== 'done') throw new ConflictException('There is nothing to review yet');
    if (!input.accept && !input.comment) throw new BadRequestException('Say what has to be redone');
    const data = { status: input.accept ? 'accepted' : 'open', reviewedById: user.id, reviewedAt: new Date(), reviewComment: input.comment ?? null, ...(input.accept ? {} : { resolvedAt: null }) };
    return this.move(user, task, data, { userId: task.assigneeId, type: input.accept ? 'checklist_task_accepted' : 'checklist_task_returned' });
  }

  async attachPhoto(user: CurrentUser, taskId: string, file: Express.Multer.File | undefined) {
    const task = await this.loadMine(user, taskId);
    if (!file) throw new BadRequestException('No file provided');
    if (!PHOTO_TYPES.has(file.mimetype)) throw new BadRequestException('Only image files (JPEG, PNG, GIF, WEBP) can be attached');
    validateUploadFile(file);
    const uploaded = await this.uploadService.uploadChecklistItemPhoto(file, user.organizationId, task.instanceId, task.itemId);
    await this.prisma.checklistTask.updateMany({ where: { id: task.id, organizationId: user.organizationId }, data: { photoObjectKey: uploaded.objectKey, photoMimeType: file.mimetype } });
    if (task.photoObjectKey) await this.uploadService.deleteObject(task.photoObjectKey).catch(() => undefined);
    return this.present(user, await this.load(user, task.id));
  }

  async photo(user: CurrentUser, taskId: string) {
    const task = await this.load(user, taskId);
    const row = await this.prisma.checklistTask.findFirst({ where: { id: task.id, organizationId: user.organizationId }, select: { photoObjectKey: true, photoMimeType: true } });
    const bytes = row?.photoObjectKey ? await this.uploadService.getObjectBytes(row.photoObjectKey, MAX_PHOTO_BYTES) : null;
    if (!bytes) throw new NotFoundException('There is no photo');
    return { bytes, mimeType: row!.photoMimeType ?? 'image/jpeg' };
  }
}
