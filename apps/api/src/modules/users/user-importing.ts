import { randomBytes } from 'node:crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { settlePeople } from '../assignment-rules/public.js';
import { AuditLogService } from '../audit-log/public.js';
import { AuthService, hashPassword, loadPasswordPolicy } from '../auth/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { UserFieldsService } from '../user-fields/public.js';
import type { UserEntryChecks } from './user-entry-checks.js';
import { checkCustomFields, cleanEmails, markDuplicateEmails, markTakenEmails, markWeakPasswords, readImportRow } from './user-import-rows.js';
import type { ImportRole } from './user-import.js';
import { userSelect } from './user-list.js';
import { completeImportRows, placeNewUsers, createPlaced, importedUsers } from './user-placement.js';
import type { UserRegistrarAccess } from './user-registrar-access.js';
import { viewerOf, type ImportRow, type ImportRowReport } from './user-service-types.js';
import type { ImportUsersInput } from './users.schemas.js';

type CreationRegistrar = Awaited<ReturnType<UserRegistrarAccess['resolveCreation']>>;

type ImportBatch = { input: ImportUsersInput; registrar: CreationRegistrar; departmentId: string | null; actorId: string | null };

/** A row with something of its own (an invitation, a placement, custom fields) is created one by one. */
function needsRowByRow(row: ImportRow, hasSchedule: boolean) {
  const { data, departmentId, role, positionId, fieldWrites } = row;
  return data!.password === undefined || departmentId !== undefined || role !== undefined || positionId !== undefined
    || (fieldWrites?.length ?? 0) > 0 || (hasSchedule && data!.shift !== undefined);
}

function summary(input: ImportUsersInput, rows: ImportRow[]) {
  const reportRows: ImportRowReport[] = rows.map((row) => row.report);
  return {
    organizationId: input.organizationId,
    mode: input.mode,
    totalRows: input.users.length,
    createdCount: reportRows.filter((row) => row.status === 'created').length,
    skippedCount: reportRows.filter((row) => row.status === 'skipped').length,
    errorCount: reportRows.filter((row) => row.errors.length > 0).length,
    rows: reportRows,
  };
}

/** Adding people from a file. */
export class UserImporting {
  constructor(
    private readonly checks: UserEntryChecks,
    private readonly registrars: UserRegistrarAccess,
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly services: { fields: UserFieldsService; authService: AuthService | undefined },
  ) {}

  async importUsers(input: ImportUsersInput, actor?: TeamScopeActor) {
    if (actor && actor.organizationId !== input.organizationId) throw new ForbiddenException('Organization mismatch');
    if (input.role !== undefined && !actor?.roles.includes('admin')) throw new ForbiddenException('Roles are granted by an administrator');
    await this.checks.ensureOrganizationExists(input.organizationId);
    const registrar = await this.registrars.resolveCreation(actor);
    const { rows, departmentId, hasSchedule } = await this.checkRows(input, actor, registrar);

    const batch = { input, registrar, departmentId, actorId: actor?.id ?? null };
    const creatable = rows.filter((row) => row.data && row.report.errors.length === 0);
    const rich = creatable.some((row) => needsRowByRow(row, hasSchedule));
    if (rich && creatable.some((row) => row.data!.password === undefined) && !this.services.authService && input.mode === 'create') {
      throw new ConflictException('Invitations are not available');
    }
    if (input.mode === 'create' && creatable.length > 0) await (rich ? this.createRowByRow(batch, creatable) : this.createTogether(batch, creatable));

    await settlePeople(this.prisma, input.organizationId, rows.flatMap((row) => (row.report.status === 'created' && row.report.userId ? [row.report.userId] : [])), 'join');
    return summary(input, rows);
  }

  /** Every row read and checked, in the order the messages are reported. */
  private async checkRows(input: ImportUsersInput, actor: TeamScopeActor | undefined, registrar: CreationRegistrar) {
    // A registrar limited to a department may leave the batch department empty when every row names its own.
    const rowsNameDepartments = input.users.some((rawUser) => typeof rawUser['department'] === 'string' && rawUser['department'].trim() !== '');
    const deferPlacement = rowsNameDepartments && !input.departmentId && registrar?.departmentIds != null;
    const departmentId = deferPlacement ? null : await this.checks.resolvePlacement(registrar, input.organizationId, input.departmentId);

    const departments = rowsNameDepartments
      ? await this.prisma.department.findMany({ where: { organizationId: input.organizationId, status: 'active' }, select: { id: true, name: true } })
      : [];
    const context = { departments, allowedDepartmentIds: registrar?.departmentIds ?? null, batchDepartmentId: departmentId, isAdmin: actor === undefined || actor.roles.includes('admin') };
    const rows = input.users.map((rawUser, index) => readImportRow(rawUser, index, context));

    markDuplicateEmails(rows);
    markWeakPasswords(rows, await loadPasswordPolicy(this.prisma, input.organizationId));
    markTakenEmails(rows, await this.checks.findExistingEmails(input.organizationId, cleanEmails(rows)));
    const hasSchedule = await checkCustomFields(this.services.fields, rows, input.organizationId, actor ? viewerOf(actor) : 'admin');
    await completeImportRows(this.prisma, input.organizationId, rows, departmentId);
    return { rows, departmentId, hasSchedule };
  }

  private async createRowByRow(batch: ImportBatch, creatable: ImportRow[]) {
    const { input, registrar, departmentId, actorId } = batch;
    await this.createImportedRows(creatable, input.organizationId, departmentId, input.role ?? (registrar ? 'learner' : undefined), actorId);
    await this.recordImport(batch, creatable[0]?.report.userId ?? null, creatable.length, { invited: creatable.filter((row) => row.report.invited).length });
  }

  private async createTogether(batch: ImportBatch, creatable: ImportRow[]) {
    const { input, registrar, departmentId, actorId } = batch;
    const usersData = await importedUsers(creatable, input.organizationId);
    const placed = Boolean(registrar || departmentId || input.role);

    const users = placed
      ? await createPlaced(this.prisma, usersData, { organizationId: input.organizationId, departmentId, role: input.role ?? (registrar ? 'learner' : undefined), actorId }, userSelect)
      : await this.prisma.$transaction(usersData.map((data) => this.prisma.user.create({ data, select: { id: true, email: true } })));
    if (placed) await this.recordImport(batch, users[0]?.id ?? null, users.length);

    const createdByEmail = new Map(users.map((user) => [user.email, user.id]));
    for (const row of creatable) {
      row.report.status = 'created';
      row.report.userId = createdByEmail.get(row.data!.email) ?? null;
    }
  }

  private async recordImport(batch: ImportBatch, targetId: string | null, count: number, extra: { invited?: number } = {}) {
    const { input, registrar, departmentId, actorId } = batch;
    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId,
      action: 'user.created',
      targetType: 'user',
      targetId,
      summary: `Imported ${count} users`,
      metadata: { departmentId, count, ...extra, ...(registrar ? { delegated: registrar.scope } : {}) },
    });
  }

  /**
   * PR 492: rows of an import file in one transaction. A row without a password becomes an `invited` user with an invitation
   * (sent after the commit, in small groups); a row with its own department or role is placed there instead of the batch values.
   */
  private async createImportedRows(
    creatable: ImportRow[],
    organizationId: string,
    batchDepartmentId: string | null,
    batchRole: ImportRole | undefined,
    actorId: string | null,
  ) {
    const prepared = await Promise.all(creatable.map(async (row) => {
      const { password, ...userData } = row.data!;
      const identity = row.activateByIdentity === true;
      const invite = password === undefined && !identity;
      // An invited user has no usable password until they accept: hash of a random secret nobody sees.
      const passwordHash = await hashPassword(password ?? randomBytes(32).toString('hex'));
      return { row, invite, data: { ...userData, ...(invite || identity ? { status: 'invited' as const } : {}), ...(identity ? { identityActivation: true } : {}), organizationId, passwordHash } };
    }));

    const deliveries = await this.prisma.$transaction(async (tx) => {
      const pending: Array<{ row: ImportRow; deliver: () => Promise<{ delivered: boolean }> }> = [];
      for (const item of prepared) {
        const user = await tx.user.create({ data: item.data, select: { id: true, email: true, firstName: true, locale: true } });
        item.row.report.userId = user.id;
        await placeNewUsers(tx, { organizationId, userIds: [user.id], departmentId: item.row.departmentId ?? batchDepartmentId, role: item.row.role ?? batchRole, actorId, positionId: item.row.positionId });
        await this.services.fields.syncShiftToSchedule(tx, organizationId, user.id, item.row.data!.shift);
        if (item.row.fieldWrites?.length) await this.services.fields.persist(tx, organizationId, user.id, item.row.fieldWrites);
        if (item.invite) pending.push({ row: item.row, deliver: await this.services.authService!.prepareInvitationFor({ ...user, organizationId }, actorId, tx) });
      }
      return pending;
    });

    creatable.forEach((row) => { row.report.status = 'created'; });
    for (let start = 0; start < deliveries.length; start += 10) {
      await Promise.all(deliveries.slice(start, start + 10).map(async ({ row, deliver }) => {
        row.report.invited = true;
        row.report.invitationDelivered = (await deliver()).delivered;
      }));
    }
  }
}
