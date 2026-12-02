import { createHash, randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { BackgroundJobsService } from '../background-jobs/public.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import { ManagerTeamScope, isManagerTeamScoped, type TeamScopeActor } from '../manager-team-scope/public.js';
import { isLearnerOnly, isOrgWideGrant } from '../auth/public.js';
import type { CourseScopedUser } from '../course-access/public.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadsService } from './longreads.service.js';

const day = 86_400_000;
const jobName = 'longreads.assignment-reminders';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export const longreadLinkToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const longreadAssignmentInput = z.object({
  target: z.enum(['user', 'group', 'department']),
  targetId: z.guid(),
  dueAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
}).strict();
export const longreadLinkInput = z.object({ token: longreadLinkToken }).strict();

const live = { deletedAt: null } as const;
type Actor = CourseScopedUser & TeamScopeActor;

/**
 * PR 552: a longread given directly to people (a person, a group, a department) with a due date, the "my materials" list,
 * and the link that opens a longread for a signed-in employee. Same rules as the standalone test (PR 523): an
 * administrator and the author assign; a manager assigns to their own team only and does not manage the link.
 */
@Injectable()
export class LongreadAssignmentsService implements OnModuleInit {
  private readonly teamScope = new ManagerTeamScope();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: BackgroundJobsService,
    private readonly entities: LongreadEntityService,
    private readonly longreads: LongreadsService,
  ) {}

  onModuleInit() {
    this.jobs.registerHandler(jobName, async () => { await this.remind(); });
    this.jobs.registerRecurring(jobName, {}, {
      schedulerId: 'longread-assignment-reminders-v1', everyMs: 15 * 60_000, attempts: 3, backoffMs: 1000,
    });
  }

  /** Administrator and author (or an instructor of a course that uses it) always; a manager only to assign. */
  async assertCanManage(longreadId: string, actor: Actor, link = false) {
    if (actor.roles.includes('manager') && !actor.roles.includes('admin') && !actor.roles.includes('instructor')) {
      if (link) throw new ForbiddenException('You cannot manage the link of this longread');
      await this.longreads.ensureEnabled(actor.organizationId);
      const longread = await this.prisma.longread.findFirst({ where: { ...live, id: longreadId, organizationId: actor.organizationId }, select: { id: true, title: true } });
      if (!longread) throw new NotFoundException('Longread not found');
      return longread;
    }
    return this.entities.assertAuthor(longreadId, actor);
  }

  async assign(longreadId: string, actor: Actor, input: z.output<typeof longreadAssignmentInput>) {
    const longread = await this.assertCanManage(longreadId, actor);
    const organizationId = actor.organizationId;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM longreads WHERE id = ${longreadId}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
      const published = await tx.longreadDocument.findFirst({ where: { longreadId, organizationId, publishedRevisionId: { not: null } }, select: { longreadId: true } });
      if (!published) throw new NotFoundException('Longread is not published');
      const recipientWhere = await this.recipients(tx, organizationId, input);
      const users = await tx.user.findMany({
        where: { ...recipientWhere, organizationId, deletedAt: null, status: { in: ['active', 'invited'] }, AND: [this.teamScope.user(actor)] },
        select: { id: true },
      });
      if (input.target === 'user' && !users.length) throw new NotFoundException('Assignment target not found');
      const existing = await tx.longreadAssignment.findMany({ where: { longreadId, organizationId, userId: { in: users.map(({ id }) => id) } } });
      const previous = new Map(existing.map((row) => [row.userId, row.dueAt.getTime()]));
      const changed = users.filter(({ id }) => previous.get(id) !== input.dueAt.getTime());
      const created = changed.filter(({ id }) => !previous.has(id));
      const updated = changed.filter(({ id }) => previous.has(id));
      if (created.length) await tx.longreadAssignment.createMany({ data: created.map(({ id }) => ({ organizationId, longreadId, userId: id, dueAt: input.dueAt })) });
      if (updated.length) {
        await tx.longreadAssignment.updateMany({ where: { longreadId, organizationId, userId: { in: updated.map(({ id }) => id) } }, data: { dueAt: input.dueAt, remindedAt: null } });
      }
      if (changed.length) {
        await tx.notification.createMany({ data: changed.map(({ id }) => this.notification(organizationId, id, longreadId, longread.title, input.dueAt, 'longread_assigned')) });
      }
      return { assigned: users.length, changed: changed.length };
    });
  }

  /** Who the longread is given to, with the reading status; a manager sees only their own team. */
  async listAssigned(longreadId: string, actor: Actor) {
    await this.assertCanManage(longreadId, actor);
    const organizationId = actor.organizationId;
    const rows = await this.prisma.longreadAssignment.findMany({
      where: { longreadId, organizationId, user: { deletedAt: null, ...(isManagerTeamScoped(actor) ? this.teamScope.user(actor) : {}) } },
      orderBy: [{ dueAt: 'asc' }, { userId: 'asc' }], take: 500,
      select: { userId: true, dueAt: true, user: { select: { firstName: true, lastName: true, email: true } } },
    });
    const readings = await this.prisma.longreadReading.findMany({
      where: { longreadId, organizationId, userId: { in: rows.map((row) => row.userId) } }, select: { userId: true, status: true },
    });
    const status = new Map(readings.map((reading) => [reading.userId, reading.status]));
    const link = await this.prisma.longread.findFirst({ where: { id: longreadId, organizationId }, select: { standaloneTokenHash: true } });
    return {
      linkEnabled: Boolean(link?.standaloneTokenHash),
      items: rows.map((row) => ({
        userId: row.userId, name: [row.user.lastName, row.user.firstName].filter(Boolean).join(' ') || row.user.email, dueAt: row.dueAt,
        status: status.get(row.userId) === 'completed' ? 'completed' as const : status.has(row.userId) ? 'in_progress' as const : 'not_started' as const,
      })),
    };
  }

  /** The longreads given to the person, with the due date and where they stand. */
  async listMine(organizationId: string, userId: string) {
    const rows = await this.prisma.longreadAssignment.findMany({
      where: { organizationId, userId, longread: { ...live, document: { is: { publishedRevisionId: { not: null } } } } },
      orderBy: [{ dueAt: 'asc' }, { longreadId: 'asc' }], take: 500,
      select: { longreadId: true, dueAt: true, source: true, longread: { select: { title: true } } },
    });
    const readings = await this.prisma.longreadReading.findMany({
      where: { organizationId, userId, longreadId: { in: rows.map((row) => row.longreadId) } }, select: { longreadId: true, status: true },
    });
    const status = new Map(readings.map((reading) => [reading.longreadId, reading.status]));
    return rows.map((row) => ({
      longreadId: row.longreadId, title: row.longread.title, dueAt: row.dueAt, source: row.source,
      status: status.get(row.longreadId) === 'completed' ? 'completed' as const : status.has(row.longreadId) ? 'in_progress' as const : 'not_started' as const,
    }));
  }

  private async recipients(tx: Prisma.TransactionClient, organizationId: string, input: z.output<typeof longreadAssignmentInput>): Promise<Prisma.UserWhereInput> {
    if (input.target === 'user') return { id: input.targetId };
    if (input.target === 'group') {
      const group = await tx.group.findFirst({ where: { id: input.targetId, organizationId, deletedAt: null, status: 'active' }, select: { id: true } });
      if (!group) throw new NotFoundException('Assignment target not found');
      const members = await tx.groupMember.findMany({ where: { groupId: group.id, organizationId, deletedAt: null }, select: { userId: true } });
      return { id: { in: members.map(({ userId }) => userId) } };
    }
    const department = await tx.department.findFirst({ where: { id: input.targetId, organizationId, status: 'active' }, select: { id: true } });
    if (!department) throw new NotFoundException('Assignment target not found');
    const departments = await getSubtreeDepartmentIds(tx, [department.id], organizationId);
    const members = await tx.departmentMembership.findMany({
      where: { organizationId, departmentId: { in: departments }, effectiveTo: null, isPrimary: true }, select: { userId: true },
    });
    return { id: { in: members.map(({ userId }) => userId) } };
  }

  /** A new link replaces the old one; revoking it removes the link. Either way everyone who opened the old link loses that access. */
  async setLink(longreadId: string, actor: Actor, enable: boolean) {
    await this.assertCanManage(longreadId, actor, true);
    const token = enable ? randomBytes(32).toString('base64url') : null;
    await this.prisma.$transaction([
      this.prisma.longread.updateMany({ where: { ...live, id: longreadId, organizationId: actor.organizationId }, data: { standaloneTokenHash: token ? digest(token) : null } }),
      this.prisma.longreadLinkAccess.deleteMany({ where: { longreadId, organizationId: actor.organizationId } }),
    ]);
    return { token };
  }

  /** A signed-in person opens the link: a valid, published longread is then readable by them until the link is renewed or revoked. */
  async openLink(longreadId: string, organizationId: string, userId: string, token: string) {
    const longread = await this.prisma.longread.findFirst({
      where: { ...live, id: longreadId, organizationId, standaloneTokenHash: digest(token), document: { is: { publishedRevisionId: { not: null } } } },
      select: { id: true, title: true },
    });
    if (!longread) throw new NotFoundException('Longread not found');
    await this.prisma.longreadLinkAccess.upsert({
      where: { longreadId_userId: { longreadId, userId } }, create: { longreadId, organizationId, userId }, update: {},
    });
    return { allowed: true, title: longread.title };
  }

  /** The reader page asks first: may this person read the longread on its own (given to them, or its link opened), and what is it called. */
  async access(longreadId: string, actor: Pick<CourseScopedUser, 'id' | 'organizationId' | 'roles'>) {
    const { organizationId, id: userId } = actor;
    const longread = await this.prisma.longread.findFirst({
      where: { ...live, id: longreadId, organizationId, document: { is: { publishedRevisionId: { not: null } } } }, select: { id: true, title: true },
    });
    if (!longread) throw new NotFoundException('Longread not found');
    if (isLearnerOnly(actor.roles) && !isOrgWideGrant(actor as never)) {
      const [assignment, link] = await Promise.all([
        this.prisma.longreadAssignment.findFirst({ where: { longreadId, organizationId, userId }, select: { userId: true } }),
        this.prisma.longreadLinkAccess.findFirst({ where: { longreadId, organizationId, userId }, select: { userId: true } }),
      ]);
      if (!assignment && !link) throw new NotFoundException('Longread not found');
    }
    return { allowed: true, title: longread.title };
  }

  /** What a manager (or the administrator) may give out: the published longreads of the organization. */
  async listAssignable(organizationId: string) {
    const rows = await this.prisma.longread.findMany({
      where: { ...live, organizationId, document: { is: { publishedRevisionId: { not: null } } } },
      orderBy: [{ title: 'asc' }, { id: 'asc' }], take: 1000, select: { id: true, title: true },
    });
    return rows;
  }

  async remind(now = new Date()) {
    const pending = await this.prisma.longreadAssignment.findMany({
      where: { remindedAt: null, dueAt: { lte: new Date(now.getTime() + day), gte: now }, longread: live },
      orderBy: [{ dueAt: 'asc' }, { longreadId: 'asc' }, { userId: 'asc' }],
      take: 200,
      include: { longread: { select: { title: true } }, user: { select: { status: true, deletedAt: true } } },
    });
    for (const row of pending) {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.longreadAssignment.updateMany({
          where: { longreadId: row.longreadId, userId: row.userId, dueAt: row.dueAt, remindedAt: null, longread: live }, data: { remindedAt: now },
        });
        if (!claimed.count || row.user.status !== 'active' || row.user.deletedAt) return;
        const done = await tx.longreadReading.findFirst({
          where: { longreadId: row.longreadId, organizationId: row.organizationId, userId: row.userId, status: 'completed' }, select: { id: true },
        });
        if (!done) await tx.notification.create({ data: this.notification(row.organizationId, row.userId, row.longreadId, row.longread.title, row.dueAt, 'longread_due_soon') });
      });
    }
  }

  async addAssignments(
    tx: Prisma.TransactionClient,
    longread: { id: string; organizationId: string; title: string },
    userIds: string[],
    dueAt: Date,
    source: 'rule' | 'catalog',
  ) {
    if (!userIds.length) return [];
    const rows = await tx.longreadAssignment.createManyAndReturn({
      data: userIds.map((userId) => ({ organizationId: longread.organizationId, longreadId: longread.id, userId, dueAt, source })),
      skipDuplicates: true,
      select: { userId: true },
    });
    if (rows.length) {
      await tx.notification.createMany({
        data: rows.map(({ userId }) => this.notification(longread.organizationId, userId, longread.id, longread.title, dueAt, 'longread_assigned')),
      });
    }
    return rows;
  }

  private notification(organizationId: string, userId: string, longreadId: string, longreadTitle: string, dueAt: Date, type: string) {
    return { organizationId, userId, type, data: { longreadId, longreadTitle, dueAt: dueAt.toISOString() }, link: `/learn/longreads/${longreadId}` };
  }
}
