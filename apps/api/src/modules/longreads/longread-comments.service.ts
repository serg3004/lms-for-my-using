import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import { LongreadEntityService } from './longread-entity.service.js';

const MAX_COMMENTS = 500;
const view = { id: true, blockId: true, authorId: true, text: true, resolvedAt: true, createdAt: true, author: { select: { firstName: true, lastName: true } } } as const;

/** Remarks of the people who prepare a longread, left on blocks of the draft. Readers never see them. */
@Injectable()
export class LongreadCommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: LongreadEntityService,
    private readonly policy: CourseAccessPolicy,
  ) {}

  /** Only who may edit the longread talks about its draft. */
  private async document(longreadId: string, actor: CurrentUser) {
    await this.entities.assertAuthor(longreadId, actor);
    const document = await this.prisma.longreadDocument.findFirst({ where: { longreadId, organizationId: actor.organizationId }, select: { id: true } });
    if (!document) throw new NotFoundException('Longread not found');
    return document.id;
  }

  private present(rows: { id: string; blockId: string; authorId: string; text: string; resolvedAt: Date | null; createdAt: Date; author: { firstName: string | null; lastName: string | null } }[], actor: CurrentUser) {
    const moderator = !this.policy.isInstructorScoped(actor);
    return rows.map(({ author, authorId, ...row }) => ({
      ...row,
      author: [author.firstName, author.lastName].filter(Boolean).join(' '),
      canDelete: moderator || authorId === actor.id,
    }));
  }

  async list(longreadId: string, actor: CurrentUser) {
    const documentId = await this.document(longreadId, actor);
    const rows = await this.prisma.longreadBlockComment.findMany({ where: { documentId }, orderBy: { createdAt: 'asc' }, take: MAX_COMMENTS, select: view });
    return this.present(rows, actor);
  }

  async add(longreadId: string, actor: CurrentUser, blockId: string, text: string) {
    const documentId = await this.document(longreadId, actor);
    const block = await this.prisma.longreadBlock.findFirst({ where: { id: blockId, organizationId: actor.organizationId, chapter: { documentId } }, select: { id: true } });
    if (!block) throw new NotFoundException('Block not found');
    await this.prisma.longreadBlockComment.create({ data: { organizationId: actor.organizationId, documentId, blockId, authorId: actor.id, text } });
    return this.list(longreadId, actor);
  }

  async resolve(longreadId: string, actor: CurrentUser, id: string, resolved: boolean) {
    const documentId = await this.document(longreadId, actor);
    const { count } = await this.prisma.longreadBlockComment.updateMany({ where: { id, documentId }, data: { resolvedAt: resolved ? new Date() : null } });
    if (!count) throw new NotFoundException('Comment not found');
    return this.list(longreadId, actor);
  }

  /** The author takes back their own remark; an administrator may remove any. */
  async remove(longreadId: string, actor: CurrentUser, id: string) {
    const documentId = await this.document(longreadId, actor);
    const comment = await this.prisma.longreadBlockComment.findFirst({ where: { id, documentId }, select: { authorId: true } });
    if (!comment) throw new NotFoundException('Comment not found');
    if (comment.authorId !== actor.id && this.policy.isInstructorScoped(actor)) throw new ForbiddenException('Only the author may delete this comment');
    await this.prisma.longreadBlockComment.deleteMany({ where: { id, documentId } });
    return this.list(longreadId, actor);
  }
}
