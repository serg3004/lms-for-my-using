import type { Prisma } from '@prisma/client';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { UserFieldsService } from '../user-fields/public.js';
import { fieldAuditMetadata } from '../user-fields/public.js';
import type { FieldChange } from '../user-fields/public.js';
import { movePosition, positionChange, rolesDiffer, settleAfterUpdate } from './user-placement.js';
import { assertNoRoleChange, UserRegistrarAccess } from './user-registrar-access.js';
import { UpdateUserInput } from './users.schemas.js';
import { userSelect } from './user-list.js';
import { viewerOf } from './user-service-types.js';
import type { UserEntryChecks } from './user-entry-checks.js';
import type { UserDirectory } from './user-directory.js';

async function replaceRole(tx: Prisma.TransactionClient, organizationId: string, userId: string, role: UpdateUserInput['role']) {
  await tx.membership.deleteMany({ where: { organizationId, userId } });
  if (role !== null && role !== undefined) await tx.membership.create({ data: { organizationId, userId, role } });
}

/** Changing a person's data. */
export class UserUpdating {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registrars: UserRegistrarAccess,
    private readonly auditLog: AuditLogService,
    private readonly checks: UserEntryChecks,
    private readonly services: { teamScope: ManagerTeamScope; fields: UserFieldsService; directory: UserDirectory },
  ) {}

  async updateUser(userId: string, actor: TeamScopeActor, input: UpdateUserInput) {
    const organizationId = actor.organizationId;
    const registrar = await this.registrars.resolve(actor);
    assertNoRoleChange(registrar, input.role);
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        ...this.services.teamScope.user(actor),
        ...this.registrars.writeWhere(registrar, actor),
        deletedAt: null,
      },
      select: { id: true, email: true, status: true, position: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (input.email !== user.email) {
      const existingEmails = await this.checks.findExistingEmails(organizationId, [input.email]);

      if (existingEmails.size > 0) {
        throw new ConflictException('User email already exists in organization');
      }
    }

    const { role, customFields, positionId: givenPositionId, ...userData } = input;
    const changedFields = [...Object.keys(userData), ...(role !== undefined ? ['role'] : []), ...(givenPositionId !== undefined ? ['position'] : [])];
    const position = await positionChange(this.prisma, organizationId, userId, user.position, { positionId: givenPositionId, title: userData.position });
    if (position.title !== undefined) userData.position = position.title ?? undefined;
    const roleChanges = role !== undefined && (await rolesDiffer(this.prisma, organizationId, userId, role));

    if (role !== undefined && role !== 'admin') await this.assertAdminRemains(organizationId, userId);

    let fieldChanges: FieldChange[] = [];
    const updated = await this.prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: userId, organizationId },
        data: { ...userData, ...(position.title === null ? { position: null } : {}) },
        select: { id: true },
      });
      if (position.moveTo) await movePosition(transaction, organizationId, userId, position.moveTo);
      await this.services.fields.syncShiftToSchedule(transaction, organizationId, userId, userData.shift);
      if (customFields) fieldChanges = await this.services.fields.applyValues(transaction, { organizationId, userId, viewer: viewerOf(actor), input: customFields, mode: 'update' });

      if (role !== undefined && roleChanges) await replaceRole(transaction, organizationId, userId, role);

      return transaction.user.findUniqueOrThrow({
        where: { id: userId, organizationId },
        select: userSelect,
      });
    });

    await this.recordUpdate(actor, updated, { fields: changedFields, ...fieldAuditMetadata(fieldChanges), ...(registrar ? { delegated: registrar.scope } : {}) });

    await settleAfterUpdate(this.prisma, organizationId, userId, { before: user.status, after: userData.status, moveTo: position.moveTo, rolesChanged: Boolean(roleChanges), fieldsChanged: fieldChanges.length > 0 });

    return (await this.services.directory.withCustomFields(actor.organizationId, viewerOf(actor), [updated]))[0]!;
  }

  private async recordUpdate(actor: TeamScopeActor, user: { id: string; email: string }, metadata: Record<string, unknown>) {
    await this.auditLog.record({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'user.updated',
      targetType: 'user',
      targetId: user.id,
      summary: `Updated user ${user.email}`,
      metadata,
    });
  }

  private async assertAdminRemains(organizationId: string, userId: string) {
    const holdsAdmin = await this.prisma.membership.findFirst({ where: { organizationId, userId, role: 'admin' }, select: { id: true } });
    if (!holdsAdmin) return;
    const remainingAdmins = await this.prisma.membership.count({ where: { organizationId, role: 'admin', userId: { not: userId } } });
    if (remainingAdmins === 0) throw new ConflictException('Cannot remove the last admin from the organization');
  }
}
