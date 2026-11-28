import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';

/** A heartbeat younger than this means the person still has the test open. */
export const PRESENCE_WINDOW_MS = 90_000;

export const coAuthorsInput = z.object({ userIds: z.array(z.guid()).max(50) });
export const creatorInput = z.object({ userId: z.guid().nullable() }).strict();

type Actor = { id: string; organizationId: string; roles: readonly string[] };
const fullName = ({ firstName, lastName }: { firstName: string; lastName: string }) => [lastName, firstName].filter(Boolean).join(' ');

/** PR 542: the soft variant of co-editing: who has the test open and who besides the author may edit it. */
@Injectable()
export class AssessmentCoEditingService {
  constructor(private readonly prisma: PrismaService) {}

  async isCoAuthor(assessmentId: string, organizationId: string, userId: string) {
    return !!await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null, coAuthorIds: { has: userId } }, select: { id: true },
    });
  }

  /** Records that the actor has the test open and answers who else does. */
  async touchPresence(assessmentId: string, actor: Actor) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId: actor.organizationId, deletedAt: null }, select: { id: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    const now = new Date();
    await this.prisma.assessmentEditorPresence.upsert({
      where: { assessmentId_userId: { assessmentId, userId: actor.id } },
      create: { assessmentId, userId: actor.id, organizationId: actor.organizationId, lastSeenAt: now },
      update: { lastSeenAt: now },
    });
    const others = await this.prisma.assessmentEditorPresence.findMany({
      where: { assessmentId, organizationId: actor.organizationId, userId: { not: actor.id }, lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_WINDOW_MS) }, user: { deletedAt: null } },
      select: { userId: true, lastSeenAt: true, user: { select: { firstName: true, lastName: true } } },
      orderBy: [{ lastSeenAt: 'desc' }, { userId: 'asc' }],
    });
    return { editors: others.map((row) => ({ userId: row.userId, name: fullName(row.user), lastSeenAt: row.lastSeenAt.toISOString() })) };
  }

  /** The person closed the editor: the warning for the others goes away at once. */
  async leave(assessmentId: string, actor: Actor) {
    await this.prisma.assessmentEditorPresence.deleteMany({ where: { assessmentId, userId: actor.id, organizationId: actor.organizationId } });
  }

  async getCoAuthors(assessmentId: string, actor: Actor) {
    const assessment = await this.owned(assessmentId, actor);
    const users = await this.prisma.user.findMany({
      where: { id: { in: assessment.coAuthorIds }, organizationId: actor.organizationId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true }, orderBy: [{ lastName: 'asc' }, { id: 'asc' }],
    });
    return { users: users.map((user) => ({ id: user.id, name: fullName(user) })) };
  }

  async setCoAuthors(assessmentId: string, actor: Actor, input: z.output<typeof coAuthorsInput>) {
    await this.owned(assessmentId, actor);
    const userIds = [...new Set(input.userIds)];
    // The editor is open to administrators and instructors only, so nobody else can be a co-author.
    const staff = await this.prisma.user.count({ where: {
      id: { in: userIds }, organizationId: actor.organizationId, deletedAt: null, status: { in: ['active', 'invited'] },
      memberships: { some: { organizationId: actor.organizationId, role: 'instructor' } },
    } });
    if (staff !== userIds.length) throw new NotFoundException('Instructor not found');
    await this.prisma.assessment.updateMany({ where: { id: assessmentId, organizationId: actor.organizationId }, data: { coAuthorIds: userIds } });
    return this.getCoAuthors(assessmentId, actor);
  }

  /** PR 571: who is recorded as the creator of the test (older tests have none); only the administrator reads and changes it. */
  async getCreator(assessmentId: string, actor: Actor) {
    this.requireAdmin(actor);
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId: actor.organizationId, deletedAt: null },
      select: { creator: { select: { id: true, firstName: true, lastName: true, deletedAt: true } } },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    const user = assessment.creator && !assessment.creator.deletedAt ? assessment.creator : null;
    return { creator: user ? { id: user.id, name: fullName(user) } : null };
  }

  async setCreator(assessmentId: string, actor: Actor, input: z.output<typeof creatorInput>) {
    this.requireAdmin(actor);
    if (input.userId) {
      const staff = await this.prisma.user.count({ where: {
        id: input.userId, organizationId: actor.organizationId, deletedAt: null, status: { in: ['active', 'invited'] },
        memberships: { some: { organizationId: actor.organizationId, role: { in: ['admin', 'instructor'] } } },
      } });
      if (!staff) throw new NotFoundException('User not found');
    }
    const { count } = await this.prisma.assessment.updateMany({
      where: { id: assessmentId, organizationId: actor.organizationId, deletedAt: null }, data: { createdBy: input.userId },
    });
    if (!count) throw new NotFoundException('Assessment not found');
    return this.getCreator(assessmentId, actor);
  }

  private requireAdmin(actor: Actor) {
    if (!actor.roles.includes('admin')) throw new ForbiddenException('Only an administrator can change the creator of an assessment');
  }

  /** Only the administrator and the author decide who else may edit the test. */
  private async owned(assessmentId: string, actor: Actor) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId: actor.organizationId, deletedAt: null }, select: { createdBy: true, coAuthorIds: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    if (!actor.roles.includes('admin') && assessment.createdBy !== actor.id) throw new ForbiddenException('Only the author can change who edits this assessment');
    return assessment;
  }
}
