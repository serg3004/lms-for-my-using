import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ensureIdentityUser } from '../auth/public.js';
import type { CurrentUser } from '../auth/public.js';
import { createUserRequestSchema, UsersService } from '../users/public.js';
import { defaultSpaceColor, spaceSlug } from './accounts.slug.js';
import { SPACE_COLORS } from './accounts.schemas.js';
import type { addSpaceAdminSchema, createSpaceSchema, updateSpaceSchema } from './accounts.schemas.js';

const MAX_SPACES = 50;
const fullName = (person: { firstName: string; lastName: string; email: string }) => [person.lastName, person.firstName].filter(Boolean).join(' ') || person.email;

/**
 * Stage 27.21: spaces. A space is an `Organization`; an account groups the spaces of one owner. The owner (one person, one user row per space)
 * creates, renames, archives and restores spaces, chooses their administrators and enters any of them; an administrator sees only their own space.
 * Nothing crosses a space border: every query below names the organization it works in.
 */
@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService, private readonly users: UsersService, private readonly auditLog: AuditLogService) {}

  /** The account of the person and whether they own it; a person of an organization without an account sees just their own space. */
  private async context(actor: CurrentUser) {
    const organization = await this.prisma.organization.findFirst({ where: { id: actor.organizationId, deletedAt: null }, select: { id: true, accountId: true, plan: true } });
    if (!organization) throw new NotFoundException('Organization not found');
    const identity = await this.prisma.accountIdentity.findFirst({ where: { users: { some: { id: actor.id, organizationId: actor.organizationId } } }, select: { id: true, isOwner: true, accountId: true } });
    return { organization, accountId: organization.accountId, identity, isOwner: Boolean(identity?.isOwner && identity.accountId === organization.accountId) };
  }

  private async owner(actor: CurrentUser) {
    if (actor.viewAs || actor.kiosk || actor.inspector) throw new ForbiddenException('This session cannot manage spaces');
    const context = await this.context(actor);
    if (!context.isOwner || !context.accountId || !context.identity) throw new ForbiddenException('Only the account owner can manage spaces');
    return { ...context, accountId: context.accountId, identity: context.identity };
  }

  private async spaceOf(accountId: string, id: string) {
    const space = await this.prisma.organization.findFirst({ where: { id, accountId, deletedAt: null }, select: { id: true, name: true, status: true } });
    if (!space) throw new NotFoundException('Space not found');
    return space;
  }

  async list(actor: CurrentUser) {
    const { accountId, isOwner } = await this.context(actor);
    const [account, rows] = await Promise.all([
      accountId ? this.prisma.account.findUnique({ where: { id: accountId }, select: { name: true } }) : null,
      this.prisma.organization.findMany({
        where: isOwner && accountId ? { accountId, deletedAt: null } : { id: actor.organizationId, deletedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: MAX_SPACES + 50,
        select: { id: true, name: true, slug: true, status: true, spaceColor: true, createdAt: true },
      }),
    ]);
    const ids = rows.map((row) => row.id);
    const [userCounts, courseCounts, assignmentCounts, admins] = await Promise.all([
      this.prisma.user.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids }, deletedAt: null, status: { in: ['active', 'invited'] } }, _count: { _all: true } }),
      this.prisma.course.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids }, deletedAt: null }, _count: { _all: true } }),
      this.prisma.assignment.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids } }, _count: { _all: true } }),
      this.prisma.membership.findMany({
        where: { organizationId: { in: ids }, role: 'admin', user: { deletedAt: null, status: { in: ['active', 'invited'] } } },
        select: { organizationId: true, user: { select: { id: true, email: true, firstName: true, lastName: true, status: true, accountIdentity: { select: { isOwner: true } } } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const spaces = rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      color: row.spaceColor ?? defaultSpaceColor(row.id, SPACE_COLORS),
      archived: row.status === 'archived',
      current: row.id === actor.organizationId,
      users: userCounts.find((item) => item.organizationId === row.id)?._count._all ?? 0,
      courses: courseCounts.find((item) => item.organizationId === row.id)?._count._all ?? 0,
      assignments: assignmentCounts.find((item) => item.organizationId === row.id)?._count._all ?? 0,
      admins: admins.filter((item) => item.organizationId === row.id).map((item) => ({ id: item.user.id, name: fullName(item.user), email: item.user.email, owner: item.user.accountIdentity?.isOwner === true, invited: item.user.status === 'invited' })),
    }));
    const ownerRow = accountId ? await this.prisma.accountIdentity.findFirst({ where: { accountId, isOwner: true }, select: { users: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, take: 1, select: { firstName: true, lastName: true, email: true } } } }) : null;
    const ownerPerson = ownerRow?.users[0];
    return { accountName: account?.name ?? null, isOwner, owner: ownerPerson ? { name: fullName(ownerPerson), email: ownerPerson.email } : null, currentOrganizationId: actor.organizationId, canCreate: isOwner && rows.length < MAX_SPACES, spaces };
  }

  /** A new space starts empty: its own organization, no courses and no people but the owner, who is its first administrator. */
  async create(actor: CurrentUser, input: z.infer<typeof createSpaceSchema>) {
    const { accountId, identity, organization: origin } = await this.owner(actor);
    const count = await this.prisma.organization.count({ where: { accountId, deletedAt: null, status: 'active' } });
    if (count >= MAX_SPACES) throw new ConflictException('The account has the most spaces it may have');
    const created = await this.prisma.$transaction(async (transaction) => {
      const space = await transaction.organization.create({
        data: { name: input.name, slug: spaceSlug(input.name), plan: origin.plan, accountId, spaceColor: input.color ?? SPACE_COLORS[count % SPACE_COLORS.length]! },
        select: { id: true, name: true },
      });
      const person = await ensureIdentityUser(transaction, identity.id, space.id);
      return { space, personId: person.id };
    });
    await this.auditLog.record({ organizationId: origin.id, actorId: actor.id, action: 'account.space_created', targetType: 'organization', targetId: created.space.id, summary: `Created the space ${created.space.name}` });
    await this.auditLog.record({ organizationId: created.space.id, actorId: created.personId, action: 'account.space_created', targetType: 'organization', targetId: created.space.id, summary: `The space ${created.space.name} was created by the account owner` });
    return { id: created.space.id };
  }

  async update(actor: CurrentUser, id: string, input: z.infer<typeof updateSpaceSchema>) {
    const { accountId } = await this.owner(actor);
    const space = await this.spaceOf(accountId, id);
    await this.prisma.organization.update({ where: { id: space.id }, data: { ...(input.name === undefined ? {} : { name: input.name }), ...(input.color === undefined ? {} : { spaceColor: input.color }) } });
    await this.auditLog.record({ organizationId: space.id, actorId: actor.organizationId === space.id ? actor.id : null, action: 'account.space_updated', targetType: 'organization', targetId: space.id, summary: `Changed the space ${space.name}`, metadata: { name: input.name ?? null, color: input.color ?? null } });
    return { id: space.id };
  }

  /** The administrator is invited by the usual invitation; the person sets their own password from the mail. */
  async addAdmin(actor: CurrentUser, id: string, input: z.infer<typeof addSpaceAdminSchema>) {
    const { accountId } = await this.owner(actor);
    const space = await this.spaceOf(accountId, id);
    if (space.status !== 'active') throw new ConflictException('The space is archived');
    const created = await this.users.createUser(createUserRequestSchema.parse({ organizationId: space.id, email: input.email, firstName: input.firstName, lastName: input.lastName, role: 'admin' }), actor.id, { ...actor, organizationId: space.id });
    await this.auditLog.record({ organizationId: space.id, actorId: actor.organizationId === space.id ? actor.id : null, action: 'account.space_admin_added', targetType: 'user', targetId: created.id, summary: `Added the administrator ${input.email} to the space ${space.name}` });
    return { id: created.id };
  }

  /** Takes the administrator role away; the person stays in the space as a learner. The owner's own row cannot be removed. */
  async removeAdmin(actor: CurrentUser, id: string, userId: string) {
    const { accountId } = await this.owner(actor);
    const space = await this.spaceOf(accountId, id);
    const person = await this.prisma.user.findFirst({ where: { id: userId, organizationId: space.id, deletedAt: null }, select: { id: true, email: true, accountIdentity: { select: { isOwner: true } }, memberships: { where: { organizationId: space.id }, select: { role: true } } } });
    if (!person || !person.memberships.some((item) => item.role === 'admin')) throw new NotFoundException('Administrator not found');
    if (person.accountIdentity?.isOwner) throw new ConflictException('The account owner stays an administrator of every space');
    await this.prisma.$transaction(async (transaction) => {
      await transaction.membership.deleteMany({ where: { organizationId: space.id, userId: person.id, role: 'admin' } });
      if (person.memberships.every((item) => item.role === 'admin')) await transaction.membership.create({ data: { organizationId: space.id, userId: person.id, role: 'learner' } });
      await transaction.session.updateMany({ where: { userId: person.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await this.auditLog.record({ organizationId: space.id, actorId: actor.organizationId === space.id ? actor.id : null, action: 'account.space_admin_removed', targetType: 'user', targetId: person.id, summary: `Removed the administrator ${person.email} from the space ${space.name}` });
    return { id: person.id };
  }

  /** «Delete» is an archive: nobody can sign in, every session ends, the data stays and the owner can restore the space. */
  async archive(actor: CurrentUser, id: string) {
    const { accountId } = await this.owner(actor);
    const space = await this.spaceOf(accountId, id);
    if (space.id === actor.organizationId) throw new ConflictException('Switch to another space before archiving this one');
    if (space.status === 'archived') return { id: space.id };
    const active = await this.prisma.organization.count({ where: { accountId, deletedAt: null, status: 'active' } });
    if (active <= 1) throw new ConflictException('The last space cannot be archived');
    await this.prisma.$transaction([
      this.prisma.organization.update({ where: { id: space.id }, data: { status: 'archived' } }),
      this.prisma.session.updateMany({ where: { organizationId: space.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'account.space_archived', targetType: 'organization', targetId: space.id, summary: `Archived the space ${space.name}` });
    return { id: space.id };
  }

  async restore(actor: CurrentUser, id: string) {
    const { accountId } = await this.owner(actor);
    const space = await this.spaceOf(accountId, id);
    if (space.status === 'archived') await this.prisma.organization.update({ where: { id: space.id }, data: { status: 'active' } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'account.space_restored', targetType: 'organization', targetId: space.id, summary: `Restored the space ${space.name}` });
    return { id: space.id };
  }
}

