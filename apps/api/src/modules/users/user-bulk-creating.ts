import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { assertPasswordPolicy } from '../../common/password-policy.js';
import { hashPassword, loadPasswordPolicy } from '../auth/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { UserFieldsService } from '../user-fields/public.js';
import { settlePeople } from '../assignment-rules/public.js';
import { createPlaced } from './user-placement.js';
import { UserRegistrarAccess } from './user-registrar-access.js';
import { CreateBulkUsersInput } from './users.schemas.js';
import { userSelect } from './user-list.js';
import { viewerOf } from './user-service-types.js';
import type { UserEntryChecks } from './user-entry-checks.js';

/** Adding a batch of people with their passwords. */
export class UserBulkCreating {
  constructor(
    private readonly checks: UserEntryChecks,
    private readonly registrars: UserRegistrarAccess,
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly fields: UserFieldsService,
  ) {}

  async createBulkUsers(input: CreateBulkUsersInput, actor?: TeamScopeActor) {
    const { registrar, departmentId } = await this.admit(input, actor);
    const emails = input.users.map((user) => user.email);
    const existingEmails = await this.checks.findExistingEmails(input.organizationId, emails);

    if (existingEmails.size > 0) {
      throw new ConflictException('User email already exists in organization');
    }

    const policy = await loadPasswordPolicy(this.prisma, input.organizationId);
    input.users.forEach((user) => assertPasswordPolicy(user.password, policy, user));

    const usersData = await Promise.all(
      input.users.map(async (user) => {
        const { password, ...userData } = user;
        const passwordHash = await hashPassword(password);

        return {
          ...userData,
          organizationId: input.organizationId,
          passwordHash,
        };
      }),
    );

    // Someone limited to a department, or a batch with its own place or role, is placed together with the accounts.
    const placed = Boolean(registrar || departmentId || input.role);
    const users = placed
      ? await createPlaced(this.prisma, usersData, { organizationId: input.organizationId, departmentId, role: input.role ?? (registrar ? 'learner' : undefined), actorId: actor?.id ?? null }, userSelect)
      : await this.prisma.$transaction(usersData.map((data) => this.prisma.user.create({ data, select: userSelect })));
    await settlePeople(this.prisma, input.organizationId, users.map((user) => user.id), 'join');

    if (placed) {
      await this.auditLog.record({
        organizationId: input.organizationId,
        actorId: actor?.id ?? null,
        action: 'user.created',
        targetType: 'user',
        targetId: users[0]?.id ?? null,
        summary: `Created ${users.length} users in bulk`,
        metadata: { departmentId, count: users.length, ...(registrar ? { delegated: registrar.scope } : {}) },
      });
    }

    return {
      organizationId: input.organizationId,
      requestedCount: input.users.length,
      createdCount: users.length,
      users,
    };
  }

  /** Who is asking and where the batch goes. */
  private async admit(input: CreateBulkUsersInput, actor?: TeamScopeActor) {
    if (actor && actor.organizationId !== input.organizationId) throw new ForbiddenException('Organization mismatch');
    if (input.role !== undefined && !actor?.roles.includes('admin')) throw new ForbiddenException('Roles are granted by an administrator');
    await this.checks.ensureOrganizationExists(input.organizationId);
    const registrar = await this.registrars.resolveCreation(actor);
    const departmentId = await this.checks.resolvePlacement(registrar, input.organizationId, input.departmentId);
    await this.fields.assertNoRequired(input.organizationId, actor ? viewerOf(actor) : 'admin');
    return { registrar, departmentId };
  }
}
