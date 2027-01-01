import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { EMPLOYEE_NUMBER_KEY } from '../auth/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { UserFieldsService } from '../user-fields/public.js';
import type { FieldViewer } from '../user-fields/public.js';
import { UserRegistrarAccess } from './user-registrar-access.js';
import { ListUsersQuery } from './users.schemas.js';
import { departmentWithChildren, listSelect, userSelect, withDepartment, type UserListExtra } from './user-list.js';
import { viewerOf } from './user-service-types.js';

/** Reading people the caller may see. */
export class UserDirectory {
  constructor(
    private readonly registrars: UserRegistrarAccess,
    private readonly fields: UserFieldsService,
    private readonly prisma: PrismaService,
    private readonly teamScope: ManagerTeamScope,
    private readonly invitationScope: OrganizationAccessScopeService,
  ) {}

  /** The users a list request (and a bulk action on "everyone matching the filter") reaches: the actor's scope plus search and status. */
  async listWhere(actor: TeamScopeActor, search?: string, status?: ListUsersQuery['status'], extra: UserListExtra = {}) {
    const { field } = extra;
    const registrar = await this.registrars.resolve(actor);
    const viewer = viewerOf(actor);
    const fieldSearch = search ? this.fields.searchClause(actor.organizationId, viewer, search) : null;
    const fieldFilter = field ? await this.fields.filterClause(actor.organizationId, viewer, field.key, field.value) : null;
    const departmentIds = extra.departmentId ? await departmentWithChildren(this.prisma, actor.organizationId, extra.departmentId) : null;
    return {
      organizationId: actor.organizationId,
      ...this.teamScope.user(actor),
      ...this.registrars.readWhere(registrar, actor.organizationId),
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(extra.role ? { memberships: { some: { role: extra.role } } } : {}),
      ...(departmentIds ? { departmentMemberships: { some: { departmentId: { in: departmentIds }, effectiveTo: null } } } : {}),
      ...(extra.groupId ? { groupMemberships: { some: { groupId: extra.groupId, deletedAt: null } } } : {}),
      ...(fieldFilter ? { AND: [fieldFilter] } : {}),
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' as const } },
              { lastName: { contains: search, mode: 'insensitive' as const } },
              { email: { contains: search, mode: 'insensitive' as const } },
              ...(fieldSearch ? [fieldSearch] : []),
            ],
          }
        : {}),
    };
  }

  /** Adds `customFields` (only the fields the actor may see) to users read from the database. */
  async withCustomFields<T extends { id: string }>(organizationId: string, viewer: FieldViewer, users: T[]): Promise<Array<T & { customFields: Record<string, string | number | boolean> }>> {
    const values = await this.fields.readValues(organizationId, users.map((user) => user.id), viewer);
    return users.map((user) => ({ ...user, customFields: values.get(user.id) ?? {} }));
  }

  async listUsers(
    ...args: [actor: TeamScopeActor, page: number, pageSize: number, search?: string, status?: ListUsersQuery['status'], extra?: UserListExtra]
  ) {
    const [actor, page, pageSize, search, status, extra = {}] = args;
    const skip = (page - 1) * pageSize;
    const where = await this.listWhere(actor, search, status, extra);
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: [{ createdAt: extra.oldestFirst ? 'asc' : 'desc' }, { id: 'asc' }], skip, take: pageSize, select: listSelect }),
      this.prisma.user.count({ where }),
    ]);
    return { items: await this.withCustomFields(actor.organizationId, viewerOf(actor), items.map(withDepartment)), page, pageSize, total };
  }

  async listInvitations(actor: TeamScopeActor, page: number, pageSize: number) {
    const where = {
      ...(await this.invitationScope.user(actor)),
      organizationId: actor.organizationId,
      status: 'invited' as const,
      deletedAt: null,
    };
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
        select: {
          id: true, firstName: true, lastName: true, middleName: true, email: true,
          userFieldValues: {
            where: { field: { key: EMPLOYEE_NUMBER_KEY, archivedAt: null }, normalizedValue: { not: '' } },
            select: { id: true },
            take: 1,
          },
          invitations: {
            where: { organizationId: actor.organizationId, activationQr: false },
            orderBy: [{ createdAt: 'desc' }, { sendCount: 'desc' }, { id: 'desc' }], take: 1,
            select: { createdAt: true, sendCount: true, expiresAt: true, revokedAt: true, usedAt: true },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    const now = new Date();
    const items = users.map(({ invitations: [latest], userFieldValues, ...user }) => ({
      canIssueActivationQr: userFieldValues.length > 0,
      ...user,
      sentAt: latest?.createdAt ?? null,
      sendCount: latest?.sendCount ?? 0,
      expiresAt: latest?.expiresAt ?? null,
      status: !latest ? 'unsent' : latest.revokedAt || latest.usedAt ? 'revoked' : latest.expiresAt <= now ? 'expired' : 'pending',
    }));
    return { items, page, pageSize, total };
  }

  async getUser(userId: string, actor: TeamScopeActor) {
    const registrar = await this.registrars.resolve(actor);
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId: actor.organizationId,
        ...this.teamScope.user(actor),
        ...this.registrars.readWhere(registrar, actor.organizationId),
        deletedAt: null,
      },
      select: userSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return (await this.withCustomFields(actor.organizationId, viewerOf(actor), [user]))[0]!;
  }
}
