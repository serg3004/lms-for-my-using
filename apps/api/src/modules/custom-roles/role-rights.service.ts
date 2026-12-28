import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { canChange, DEFAULT_HOLDERS, RIGHT_KEYS, roleHolds, SYSTEM_ROLES, type RightKey, type RightOverride, type SystemRole } from '@lms/shared/role-rights';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { activeCustomRoleIds, catalogCovers, effectiveRights, loadRightOverrides } from '../auth/public.js';
import { CustomRolesService } from './custom-roles.service.js';
import type { CreateRightsRoleInput, EditRightsRoleInput, UpdateRoleRightsInput } from './role-rights.schemas.js';

const isSystemRole = (value: string): value is SystemRole => (SYSTEM_ROLES as readonly string[]).includes(value);
const customSelect = { id: true, name: true, description: true, color: true, version: true, permissions: { select: { action: true, scope: true } } } as const;

/**
 * Stage 28.9: the screens «Роли» and «Роли и права». A column of the matrix is a built-in role or a custom one; only the
 * ticks that differ from the column's base (the built-in default, or the catalog actions of a custom role) are stored.
 */
@Injectable()
export class RoleRightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: CustomRolesService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  async matrix(organizationId: string) {
    const [overrides, custom, members, assignments] = await Promise.all([
      loadRightOverrides(this.prisma, organizationId),
      this.prisma.customRole.findMany({ where: { organizationId, state: 'active' }, select: customSelect, orderBy: { name: 'asc' } }),
      this.prisma.membership.findMany({ where: { organizationId, user: { status: { not: 'archived' } } }, select: { role: true, userId: true } }),
      this.prisma.userCustomRoleAssignment.findMany({ where: { organizationId, state: 'active', user: { status: { not: 'archived' } } }, select: { roleId: true } }),
    ]);
    return {
      roles: [
        ...SYSTEM_ROLES.map((role) => ({
          key: role,
          system: true as const,
          userCount: new Set(members.filter((item) => item.role === role).map((item) => item.userId)).size,
          rights: RIGHT_KEYS.filter((right) => roleHolds(role, right, overrides)),
        })),
        ...custom.map((role) => ({
          key: role.id,
          system: false as const,
          name: role.name,
          description: role.description,
          color: role.color,
          version: role.version,
          userCount: assignments.filter((item) => item.roleId === role.id).length,
          rights: RIGHT_KEYS.filter((right) => this.customHolds(role, right, overrides)),
        })),
      ],
    };
  }

  async update(organizationId: string, input: UpdateRoleRightsInput, actorId: string) {
    const ids = [...new Set(input.changes.map((change) => change.role).filter((role) => !isSystemRole(role)))];
    const custom = ids.length ? await this.prisma.customRole.findMany({ where: { organizationId, state: 'active', id: { in: ids } }, select: customSelect }) : [];
    if (custom.length !== ids.length) throw new NotFoundException('Role not found');

    const writes = input.changes.map((change) => {
      const right = change.right as RightKey;
      const system = isSystemRole(change.role);
      if (!canChange(system ? (change.role as SystemRole) : 'custom', right)) throw new BadRequestException(`The right ${right} cannot be changed for this role`);
      const base = system ? DEFAULT_HOLDERS[right].includes(change.role as SystemRole) : catalogCovers(custom.find((role) => role.id === change.role)!.permissions, right);
      const where = { organizationId, roleKey: change.role, rightKey: right };
      return change.granted === base
        ? this.prisma.roleRightOverride.deleteMany({ where })
        : this.prisma.roleRightOverride.upsert({ where: { organizationId_roleKey_rightKey: where }, create: { ...where, granted: change.granted }, update: { granted: change.granted } });
    });
    await this.prisma.$transaction(writes);
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'role_rights.updated',
      targetType: 'role_rights',
      targetId: organizationId,
      summary: `Changed ${input.changes.length} rights of roles`,
      metadata: { changes: input.changes.map((change) => `${change.role}:${change.right}:${change.granted ? 'on' : 'off'}`) },
    });
    return this.matrix(organizationId);
  }

  /** «Создать роль» and «Дублировать»: a custom role that may start with the rights of any other role. Custom roles are switched on. */
  async createRole(organizationId: string, input: CreateRightsRoleInput, actorId: string) {
    const basedOn = input.basedOn ?? null;
    const source = basedOn && !isSystemRole(basedOn) ? basedOn : undefined;
    const role = await this.roles.createFrom(organizationId, { name: input.name, description: input.description ?? null, ...(source ? { basedOnRoleId: source } : {}) }, actorId);
    const overrides = basedOn ? await loadRightOverrides(this.prisma, organizationId) : [];
    const rows = source
      ? overrides.filter((item) => item.role === source)
      : basedOn
        ? RIGHT_KEYS.filter((right) => canChange('custom', right) && roleHolds(basedOn, right, overrides)).map((right) => ({ right, granted: true }))
        : [];
    await this.prisma.$transaction([
      this.prisma.organization.update({ where: { id: organizationId }, data: { customRolesEnabled: true } }),
      this.prisma.customRole.update({ where: { id: role.id, organizationId }, data: { color: input.color ?? null } }),
      this.prisma.roleRightOverride.createMany({ data: rows.map((row) => ({ organizationId, roleKey: role.id, rightKey: row.right, granted: row.granted })) }),
    ]);
    return this.matrix(organizationId);
  }

  async editRole(organizationId: string, roleId: string, input: EditRightsRoleInput, actorId: string) {
    const { color, ...rest } = input;
    if (rest.name !== undefined || rest.description !== undefined) await this.roles.updateRole(organizationId, roleId, rest, actorId);
    else await this.roles.getRole(organizationId, roleId);
    if (color) await this.prisma.customRole.updateMany({ where: { id: roleId, organizationId }, data: { color } });
    return this.matrix(organizationId);
  }

  /** «Проверить доступ человека»: every right the chosen person holds now and the columns it comes from. */
  async userRights(organizationId: string, userId: string) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, organizationId }, select: { memberships: { where: { organizationId }, select: { role: true } } } });
    if (!user) throw new NotFoundException('User not found');
    const system = user.memberships.map((item) => item.role);
    const roles = [...system, ...(await activeCustomRoleIds(this.prisma, organizationId, userId))];
    return { roles, rights: await effectiveRights(this.prisma, organizationId, userId, system) };
  }

  private customHolds(role: { id: string; permissions: readonly { action: string }[] }, right: RightKey, overrides: readonly RightOverride[]) {
    return overrides.find((item) => item.role === role.id && item.right === right)?.granted ?? catalogCovers(role.permissions, right);
  }
}
