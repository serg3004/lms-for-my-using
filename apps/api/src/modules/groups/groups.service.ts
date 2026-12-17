import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { LEGACY_LIST_LIMIT } from '../../common/query-limits.js';
import { matchGroupRule, syncDynamicGroup, groupRuleSchema } from './groups.dynamic.js';
import type { GroupRule } from './groups.dynamic.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import {
  AssignGroupManagerInput,
  AssignGroupMemberInput,
  CreateGroupInput,
  ListGroupsFilter,
  UpdateGroupInput,
} from './groups.schemas.js';

const groupSelect = {
  id: true,
  organizationId: true,
  name: true,
  slug: true,
  description: true,
  location: true,
  status: true,
  isDynamic: true,
  rule: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { members: { where: { deletedAt: null } } } },
  managers: {
    where: { deletedAt: null },
    select: {
      manager: { select: { id: true, firstName: true, lastName: true } },
    },
  },
} as const;

const userSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
} as const;

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
  ) {}

  async listGroups(organizationId: string, filter: ListGroupsFilter = 'active') {
    const where =
      filter === 'deleted'
        ? { organizationId, deletedAt: { not: null } }
        : { organizationId, deletedAt: null, status: filter };

    return this.prisma.group.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: LEGACY_LIST_LIMIT,
      select: groupSelect,
    });
  }

  async getGroup(groupId: string, organizationId: string) {
    const group = await this.prisma.group.findFirst({
      where: {
        id: groupId,
        organizationId,
        deletedAt: null,
      },
      select: groupSelect,
    });

    if (!group) {
      throw new NotFoundException('Group not found');
    }

    return group;
  }

  async createGroup(input: CreateGroupInput, actorId: string | null = null) {
    const organization = await this.prisma.organization.findFirst({
      where: {
        id: input.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    const existingGroup = await this.prisma.group.findUnique({
      where: {
        organizationId_slug: {
          organizationId: input.organizationId,
          slug: input.slug,
        },
      },
      select: { id: true },
    });

    if (existingGroup) {
      throw new ConflictException('Group slug already exists in organization');
    }

    const { rule, ...rest } = input;
    if (input.isDynamic && !rule) {
      throw new BadRequestException('A dynamic group needs a rule');
    }
    const created = await this.prisma.group.create({
      data: { ...rest, ...(rule && input.isDynamic ? { rule } : {}) },
      select: groupSelect,
    });
    if (created.isDynamic) await syncDynamicGroup(this.prisma, input.organizationId, created.id, groupRuleSchema.parse(created.rule));

    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId,
      action: 'group.created',
      targetType: 'group',
      targetId: created.id,
      summary: `Created group ${created.name}`,
    });

    return created;
  }

  async updateGroup(groupId: string, organizationId: string, input: UpdateGroupInput, actorId: string | null = null) {
    const group = await this.prisma.group.findFirst({
      where: { id: groupId, organizationId, deletedAt: null },
      select: { id: true, isDynamic: true, rule: true },
    });

    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const { rule, isDynamic, ...rest } = input;
    const dynamic = isDynamic ?? group.isDynamic;
    const nextRule = rule === undefined ? group.rule : rule;
    if (dynamic && !nextRule) {
      throw new BadRequestException('A dynamic group needs a rule');
    }

    const updated = await this.prisma.group.update({
      where: { id: groupId, organizationId },
      data: { ...rest, isDynamic: dynamic, rule: dynamic && nextRule ? (nextRule as Prisma.InputJsonValue) : Prisma.DbNull },
      select: groupSelect,
    });
    if (updated.isDynamic) await syncDynamicGroup(this.prisma, organizationId, updated.id, groupRuleSchema.parse(updated.rule));

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'group.updated',
      targetType: 'group',
      targetId: groupId,
      summary: `Updated group ${updated.name}`,
      metadata: { fields: Object.keys(input) },
    });

    return updated;
  }

  async listMembers(groupId: string, organizationId: string) {
    await this.ensureGroupExists(groupId, organizationId);

    return this.fetchMembers(groupId, organizationId);
  }

  async addMember(groupId: string, organizationId: string, input: AssignGroupMemberInput, actor: TeamScopeActor) {
    await this.ensureManagedGroupExists(groupId, organizationId, actor, true);
    await this.ensureUserExists(input.userId, organizationId);

    await this.prisma.groupMember.upsert({
      where: { groupId_userId: { groupId, userId: input.userId } },
      create: { groupId, userId: input.userId, organizationId },
      update: { deletedAt: null },
    });

    return this.fetchMembers(groupId, organizationId);
  }

  async removeMember(groupId: string, organizationId: string, userId: string, actor: TeamScopeActor) {
    await this.ensureManagedGroupExists(groupId, organizationId, actor, true);

    const member = await this.prisma.groupMember.findFirst({
      where: { groupId, userId, organizationId, deletedAt: null },
      select: { groupId: true, userId: true },
    });

    if (!member) {
      throw new NotFoundException('Group member not found');
    }

    await this.prisma.groupMember.update({
      where: { groupId_userId: { groupId, userId } },
      data: { deletedAt: new Date() },
    });

    return this.fetchMembers(groupId, organizationId);
  }

  async listManagers(groupId: string, organizationId: string) {
    await this.ensureGroupExists(groupId, organizationId);

    return this.fetchManagers(groupId, organizationId);
  }

  async addManager(groupId: string, organizationId: string, input: AssignGroupManagerInput, actor: TeamScopeActor) {
    this.ensureAdmin(actor);
    await this.ensureGroupExists(groupId, organizationId);
    await this.ensureUserExists(input.managerId, organizationId);

    await this.prisma.managerGroup.upsert({
      where: { groupId_managerId: { groupId, managerId: input.managerId } },
      create: { groupId, managerId: input.managerId, organizationId },
      update: { deletedAt: null },
    });

    return this.fetchManagers(groupId, organizationId);
  }

  async removeManager(groupId: string, organizationId: string, managerId: string, actor: TeamScopeActor) {
    this.ensureAdmin(actor);
    await this.ensureGroupExists(groupId, organizationId);

    const manager = await this.prisma.managerGroup.findFirst({
      where: { groupId, managerId, organizationId, deletedAt: null },
      select: { groupId: true, managerId: true },
    });

    if (!manager) {
      throw new NotFoundException('Group manager not found');
    }

    await this.prisma.managerGroup.update({
      where: { groupId_managerId: { groupId, managerId } },
      data: { deletedAt: new Date() },
    });

    return this.fetchManagers(groupId, organizationId);
  }

  private async fetchMembers(groupId: string, organizationId: string) {
    const members = await this.prisma.groupMember.findMany({
      where: { groupId, organizationId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: LEGACY_LIST_LIMIT,
      select: { user: { select: userSummarySelect } },
    });

    return members.map((member) => member.user);
  }

  private async fetchManagers(groupId: string, organizationId: string) {
    const managers = await this.prisma.managerGroup.findMany({
      where: { groupId, organizationId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: LEGACY_LIST_LIMIT,
      select: { manager: { select: userSummarySelect } },
    });

    return managers.map((entry) => entry.manager);
  }

  private async ensureGroupExists(groupId: string, organizationId: string) {
    const group = await this.prisma.group.findFirst({
      where: { id: groupId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!group) {
      throw new NotFoundException('Group not found');
    }
  }

  /** Stage 27.8: how many active people a rule picks now (the preview in the group dialog). */
  async previewRule(organizationId: string, rule: GroupRule) {
    return { count: (await matchGroupRule(this.prisma, organizationId, rule)).length };
  }

  /** Stage 27.8: recompute the members of one dynamic group, or of all of them, from the rule. */
  async syncDynamic(organizationId: string, groupId?: string) {
    const groups = await this.prisma.group.findMany({
      where: { organizationId, deletedAt: null, isDynamic: true, ...(groupId ? { id: groupId } : {}) },
      select: { id: true, rule: true },
    });
    if (groupId && groups.length === 0) {
      throw new NotFoundException('Dynamic group not found');
    }
    let joined = 0;
    let left = 0;
    for (const group of groups) {
      const result = await syncDynamicGroup(this.prisma, organizationId, group.id, groupRuleSchema.parse(group.rule));
      joined += result.joined;
      left += result.left;
    }
    return { groups: groups.length, joined, left };
  }

  private async ensureManagedGroupExists(groupId: string, organizationId: string, actor: TeamScopeActor, manual = false) {
    const group = await this.prisma.group.findFirst({
      where: { id: groupId, organizationId, ...this.teamScope.group(actor), deletedAt: null },
      select: { id: true, isDynamic: true },
    });

    if (!group) {
      throw new NotFoundException('Group not found');
    }
    if (group.isDynamic && manual) {
      throw new ConflictException('Members of a dynamic group follow its rule');
    }
  }

  private ensureAdmin(actor: TeamScopeActor) {
    if (!actor.roles.includes('admin')) {
      throw new ForbiddenException('Only administrators can manage group managers');
    }
  }

  private async ensureUserExists(userId: string, organizationId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
  }
}
