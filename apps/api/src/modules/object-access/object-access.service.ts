import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { ObjectType, SetCoverInput, SetObjectAccessInput } from './object-access.schemas.js';

export type AccessActor = { id: string; organizationId: string; roles: string[] };
export type AccessLevel = 'view' | 'edit';

const isAdmin = (actor: AccessActor) => actor.roles.includes('admin');

function person(user: { firstName: string; lastName: string; email: string }): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/**
 * Stage 27.15: «Доступ к объекту». An object is open to everybody who may use its section until somebody narrows it to chosen
 * people (`selected`). Administrators always pass. A listed person opens the object at `view` and changes it at `edit`.
 * No row means `all`, so nothing existing changes until a mode is set.
 */
@Injectable()
export class ObjectAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** `null` means the person may not even open the object; `edit` is everything. */
  async levelOf(actor: AccessActor, type: ObjectType, id: string): Promise<AccessLevel | null> {
    if (isAdmin(actor)) return 'edit';
    const row = await this.prisma.objectAccess.findUnique({
      where: { organizationId_targetType_targetId: { organizationId: actor.organizationId, targetType: type, targetId: id } },
      select: { mode: true, members: { where: { userId: actor.id }, select: { level: true } } },
    });
    if (!row || row.mode !== 'selected') return 'edit';
    return (row.members[0]?.level as AccessLevel | undefined) ?? null;
  }

  /** The object must exist in the organization: a note or a right cannot hang on nothing. */
  private async assertExists(organizationId: string, type: ObjectType, id: string): Promise<void> {
    const where = { id, organizationId };
    const found = type === 'course' ? await this.prisma.course.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
      : type === 'checklist' ? await this.prisma.checklist.findFirst({ where, select: { id: true } })
        : type === 'longread' ? await this.prisma.longread.findFirst({ where, select: { id: true } })
          : type === 'assessment' ? await this.prisma.assessment.findFirst({ where, select: { id: true } })
            : await this.prisma.department.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException('Not found');
  }

  async assertOpen(actor: AccessActor, type: ObjectType, id: string): Promise<void> {
    if ((await this.levelOf(actor, type, id)) === null) throw new NotFoundException('Not found');
  }

  async assertEdit(actor: AccessActor, type: ObjectType, id: string): Promise<void> {
    const level = await this.levelOf(actor, type, id);
    if (level === null) throw new NotFoundException('Not found');
    if (level !== 'edit') throw new ForbiddenException('You may open this object, but not change it');
  }

  /** Ids of the objects of one kind that the person may not open: the lists hide them. */
  async hiddenIds(actor: AccessActor, type: ObjectType): Promise<Set<string>> {
    if (isAdmin(actor)) return new Set();
    const rows = await this.prisma.objectAccess.findMany({
      where: { organizationId: actor.organizationId, targetType: type, mode: 'selected', members: { none: { userId: actor.id } } },
      select: { targetId: true },
    });
    return new Set(rows.map((row) => row.targetId));
  }

  async get(actor: AccessActor, type: ObjectType, id: string) {
    await this.assertExists(actor.organizationId, type, id);
    await this.assertOpen(actor, type, id);
    const row = await this.prisma.objectAccess.findUnique({
      where: { organizationId_targetType_targetId: { organizationId: actor.organizationId, targetType: type, targetId: id } },
      include: { members: { include: { user: { select: { firstName: true, lastName: true, email: true } } }, orderBy: { createdAt: 'asc' } } },
    });
    return {
      mode: (row?.mode ?? 'all') as 'all' | 'selected',
      level: (await this.levelOf(actor, type, id))!,
      members: (row?.members ?? []).map((member) => ({ userId: member.userId, name: person(member.user), email: member.user.email, level: member.level as AccessLevel })),
    };
  }

  async set(actor: AccessActor, type: ObjectType, id: string, input: SetObjectAccessInput) {
    await this.assertExists(actor.organizationId, type, id);
    await this.assertEdit(actor, type, id);
    const userIds = [...new Set(input.members.map((member) => member.userId))];
    const known = await this.prisma.user.count({ where: { id: { in: userIds }, organizationId: actor.organizationId, deletedAt: null } });
    if (known !== userIds.length) throw new NotFoundException('User not found');
    // The one who narrows the access to chosen people must not lock themselves out.
    const members = input.members.filter((member, index, all) => all.findIndex((other) => other.userId === member.userId) === index);
    if (input.mode === 'selected' && !isAdmin(actor) && !members.some((member) => member.userId === actor.id && member.level === 'edit')) {
      members.push({ userId: actor.id, level: 'edit' });
    }
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.objectAccess.upsert({
        where: { organizationId_targetType_targetId: { organizationId: actor.organizationId, targetType: type, targetId: id } },
        create: { organizationId: actor.organizationId, targetType: type, targetId: id, mode: input.mode, updatedById: actor.id },
        update: { mode: input.mode, updatedById: actor.id },
        select: { id: true },
      });
      await tx.objectAccessMember.deleteMany({ where: { accessId: row.id } });
      if (input.mode === 'selected' && members.length) {
        await tx.objectAccessMember.createMany({ data: members.map((member) => ({ accessId: row.id, userId: member.userId, level: member.level })) });
      }
    });
    await this.auditLog.record({
      organizationId: actor.organizationId, actorId: actor.id, action: 'object_access.updated', targetType: type, targetId: id,
      summary: input.mode === 'selected' ? `Limited the access to ${members.length} people` : 'Opened the access to everybody who may use the section',
      metadata: { mode: input.mode, members: input.mode === 'selected' ? members.length : 0 },
    });
    return this.get(actor, type, id);
  }

  /** People to pick from in the access window. */
  async candidates(actor: AccessActor, search: string) {
    const users = await this.prisma.user.findMany({
      where: {
        organizationId: actor.organizationId, deletedAt: null, status: 'active',
        ...(search ? { OR: [{ firstName: { contains: search, mode: 'insensitive' } }, { lastName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {}),
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 20,
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    return users.map((user) => ({ id: user.id, name: person(user), email: user.email }));
  }

  // ---- comments ----

  async listComments(actor: AccessActor, type: ObjectType, id: string) {
    await this.assertExists(actor.organizationId, type, id);
    await this.assertOpen(actor, type, id);
    const rows = await this.prisma.objectComment.findMany({
      where: { organizationId: actor.organizationId, targetType: type, targetId: id, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: 500,
      include: { author: { select: { firstName: true, lastName: true, email: true } } },
    });
    return rows.map((row) => ({ id: row.id, body: row.body, createdAt: row.createdAt.toISOString(), authorId: row.authorId, author: person(row.author), mine: row.authorId === actor.id }));
  }

  async addComment(actor: AccessActor, type: ObjectType, id: string, body: string) {
    await this.assertExists(actor.organizationId, type, id);
    await this.assertOpen(actor, type, id);
    const row = await this.prisma.objectComment.create({ data: { organizationId: actor.organizationId, targetType: type, targetId: id, authorId: actor.id, body } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'object_comment.created', targetType: type, targetId: id, summary: 'Wrote a comment' });
    return { id: row.id };
  }

  async deleteComment(actor: AccessActor, commentId: string) {
    const row = await this.prisma.objectComment.findFirst({ where: { id: commentId, organizationId: actor.organizationId, deletedAt: null } });
    if (!row) throw new NotFoundException('Comment not found');
    if (row.authorId !== actor.id && !isAdmin(actor)) throw new ForbiddenException('Only the author or an administrator can delete a comment');
    await this.prisma.objectComment.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'object_comment.deleted', targetType: row.targetType, targetId: row.targetId, summary: 'Deleted a comment' });
  }

  // ---- history ----

  async history(actor: AccessActor, type: ObjectType, id: string, page: number, pageSize: number) {
    await this.assertExists(actor.organizationId, type, id);
    await this.assertOpen(actor, type, id);
    const where = { organizationId: actor.organizationId, targetType: type, targetId: id } as const;
    const upTo = page * pageSize;
    // A department keeps its own events in the structure journal; they are merged with the audit entries (rights, notes).
    const [rows, total, events, eventTotal] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: upTo, select: { id: true, action: true, summary: true, actorId: true, createdAt: true } }),
      this.prisma.auditLog.count({ where }),
      type === 'department'
        ? this.prisma.orgStructureEvent.findMany({ where: { organizationId: actor.organizationId, entityType: 'department', entityId: id }, orderBy: { createdAt: 'desc' }, take: upTo, select: { id: true, eventType: true, actorId: true, createdAt: true } })
        : Promise.resolve([]),
      type === 'department' ? this.prisma.orgStructureEvent.count({ where: { organizationId: actor.organizationId, entityType: 'department', entityId: id } }) : Promise.resolve(0),
    ]);
    const merged = [
      ...rows.map((row) => ({ id: row.id, action: row.action, summary: row.summary, actorId: row.actorId, at: row.createdAt })),
      ...events.map((event) => ({ id: event.id, action: event.eventType, summary: event.eventType, actorId: event.actorId, at: event.createdAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice((page - 1) * pageSize, upTo);
    const actorIds = [...new Set(merged.map((row) => row.actorId).filter((value): value is string => !!value))];
    const actors = actorIds.length ? await this.prisma.user.findMany({ where: { id: { in: actorIds }, organizationId: actor.organizationId }, select: { id: true, firstName: true, lastName: true, email: true } }) : [];
    const names = new Map(actors.map((user) => [user.id, person(user)]));
    return {
      items: merged.map((row) => ({ id: row.id, action: row.action, summary: row.summary, at: row.at.toISOString(), actor: row.actorId ? names.get(row.actorId) ?? null : null })),
      page, pageSize, total: total + eventTotal,
    };
  }

  // ---- covers (stage 27.16) ----

  async listCovers(actor: AccessActor, type: 'longread' | 'assessment' | 'checklist') {
    const rows = await this.prisma.objectCover.findMany({ where: { organizationId: actor.organizationId, targetType: type }, take: 5000, select: { targetId: true, color: true, icon: true } });
    return { items: rows.map((row) => ({ id: row.targetId, color: row.color, icon: row.icon })) };
  }

  async setCover(actor: AccessActor, type: 'longread' | 'assessment' | 'checklist', id: string, input: SetCoverInput) {
    await this.assertExists(actor.organizationId, type, id);
    await this.assertEdit(actor, type, id);
    const key = { organizationId_targetType_targetId: { organizationId: actor.organizationId, targetType: type, targetId: id } };
    if (!input.color && !input.icon) await this.prisma.objectCover.deleteMany({ where: { organizationId: actor.organizationId, targetType: type, targetId: id } });
    else await this.prisma.objectCover.upsert({ where: key, create: { organizationId: actor.organizationId, targetType: type, targetId: id, color: input.color, icon: input.icon }, update: { color: input.color, icon: input.icon } });
    return { id, color: input.color, icon: input.icon };
  }
}
