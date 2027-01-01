import type { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { noEmailAddress } from '../../common/no-email.js';
import { assertPasswordPolicy } from '../../common/password-policy.js';
import { AuthService, hashPassword, loadPasswordPolicy } from '../auth/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { UserFieldsService } from '../user-fields/public.js';
import { fieldAuditMetadata } from '../user-fields/public.js';
import type { FieldChange } from '../user-fields/public.js';
import { activePositions, findPosition, settlePeople } from '../assignment-rules/public.js';
import { departmentDefaults } from '../departments/public.js';
import { assignablePosition, placeNewUsers } from './user-placement.js';
import { UserRegistrarAccess } from './user-registrar-access.js';
import { CreateUserRequestInput } from './users.schemas.js';
import { userSelect } from './user-list.js';
import { viewerOf, userLabel, hasEmployeeNumber } from './user-service-types.js';
import type { UserEntryChecks } from './user-entry-checks.js';
import type { UserDirectory } from './user-directory.js';

type CreateExtras = { inspector?: { visible: string[]; accessUntil: Date } };
type ProfileData = { position?: string | null; locale?: string; timezone?: string; status?: string };
type NewUserData = Omit<Prisma.UserUncheckedCreateInput, 'email' | 'passwordHash'> & { shift?: string | null };
type CreatedPerson = { id: string; email: string; firstName: string; lastName: string };
type CreationRegistrar = Awaited<ReturnType<UserRegistrarAccess['resolveCreation']>>;
type NewPerson = {
  userData: NewUserData;
  email: string;
  passwordHash: string;
  invite: boolean;
  wantsTemporary: boolean;
  position: { id: string } | null | undefined;
};
type CreateContext = {
  input: CreateUserRequestInput;
  actorId: string | null;
  actor: TeamScopeActor | undefined;
  registrar: CreationRegistrar;
  departmentId: string | null;
  extras: CreateExtras | undefined;
};

/** PR 501: no mailbox means there is nothing to invite, so the person needs a way in that does not use mail, and a number to be found by. */
function assertWayInChosen({ password, temporaryPassword, activateByIdentity, email, customFields }: CreateUserRequestInput) {
  if (temporaryPassword && password !== undefined) throw new BadRequestException('A temporary password and a chosen password cannot be combined');
  if (activateByIdentity && (password !== undefined || temporaryPassword)) throw new BadRequestException('Activation by employee number cannot be combined with a password');
  const noMailbox = email === undefined;
  if (noMailbox && !temporaryPassword && !activateByIdentity) throw new BadRequestException('Without an email choose a temporary password or activation by employee number');
  if ((noMailbox || activateByIdentity) && !hasEmployeeNumber(customFields)) throw new BadRequestException('The employee number is required for a person without an email or with activation by employee number');
}

/** Adding one person. */
export class UserCreating {
  constructor(
    private readonly checks: UserEntryChecks,
    private readonly registrars: UserRegistrarAccess,
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly services: { authService: AuthService | undefined; fields: UserFieldsService; directory: UserDirectory },
  ) {}

  async createUser(...args: [input: CreateUserRequestInput, actorId?: string | null, actor?: TeamScopeActor, extras?: CreateExtras]) {
    const [input, actorId = null, actor, extras] = args;
    const { registrar, departmentId } = await this.admit(input, actor);
    const person = await this.describe(input, departmentId);
    const { created: createdRow, fieldChanges, deliverInvitation } = await this.insert(person, { input, actorId, actor, registrar, departmentId, extras });
    const viewer = actor ? viewerOf(actor) : 'admin';
    const created = (await this.services.directory.withCustomFields(input.organizationId, viewer, [createdRow]))[0]!;

    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId,
      action: 'user.created',
      targetType: 'user',
      targetId: created.id,
      summary: `Created user ${userLabel(created)}`,
      ...(registrar || departmentId || input.role || fieldChanges.length > 0 ? { metadata: { departmentId, ...fieldAuditMetadata(fieldChanges), ...(registrar ? { delegated: registrar.scope } : {}) } } : {}),
    });

    // Stage 27.9: the groups and the course rules for a new employee run right after the account exists.
    await settlePeople(this.prisma, input.organizationId, [created.id], 'join');

    if (person.wantsTemporary) return this.withTemporaryPassword(created, input.organizationId, actorId);
    if (!person.invite) return created;
    return this.withInvitation(created, input.organizationId, actorId, deliverInvitation!);
  }

  /** Who is asking and where the person goes. */
  private async admit(input: CreateUserRequestInput, actor?: TeamScopeActor) {
    if (actor && actor.organizationId !== input.organizationId) throw new ForbiddenException('Organization mismatch');
    if (input.role !== undefined && !actor?.roles.includes('admin')) throw new ForbiddenException('Roles are granted by an administrator');
    await this.checks.ensureOrganizationExists(input.organizationId);
    const registrar = await this.registrars.resolveCreation(actor);
    const departmentId = await this.checks.resolvePlacement(registrar, input.organizationId, input.departmentId);
    if (input.email !== undefined) {
      const existingEmails = await this.checks.findExistingEmails(input.organizationId, [input.email]);
      if (existingEmails.size > 0) throw new ConflictException('User email already exists in organization');
    }
    return { registrar, departmentId };
  }

  /** The row to write and how the person will first sign in. */
  private async describe(input: CreateUserRequestInput, departmentId: string | null) {
    const userData: Record<string, unknown> & ProfileData = { ...input };
    for (const own of ['password', 'temporaryPassword', 'customFields', 'activateByIdentity', 'email', 'positionId', 'departmentId', 'role']) delete userData[own];
    const position = await this.placeProfile(userData, input, departmentId);
    const way = await this.wayIn(input);
    if (way.invite || input.activateByIdentity) userData.status = 'invited';
    return { userData: userData as NewUserData, position, ...way };
  }

  /** The catalog position and the department's language and time zone. */
  private async placeProfile(userData: ProfileData, input: CreateUserRequestInput, departmentId: string | null) {
    const position = input.positionId
      ? await assignablePosition(this.prisma, input.organizationId, input.positionId)
      : findPosition(userData.position ? await activePositions(this.prisma, input.organizationId) : [], userData.position);
    if (position) userData.position = position.title;
    const defaults = await departmentDefaults(this.prisma, input.organizationId, departmentId);
    userData.locale ??= defaults.locale;
    userData.timezone ??= defaults.timezone;
    return position;
  }

  private async wayIn(input: CreateUserRequestInput) {
    const { password, temporaryPassword: wantsTemporary, activateByIdentity, email: givenEmail } = input;
    assertWayInChosen(input);
    if (wantsTemporary && !this.services.authService) throw new ConflictException('Temporary passwords are not available');
    const invite = password === undefined && !wantsTemporary && !activateByIdentity;
    const email = givenEmail ?? noEmailAddress();
    if (password !== undefined) assertPasswordPolicy(password, await loadPasswordPolicy(this.prisma, input.organizationId), { ...input, email });
    if (invite && !this.services.authService) throw new ConflictException('Invitations are not available');
    // An invited user has no usable password until they accept: hash of a random secret nobody sees.
    const passwordHash = await hashPassword(password ?? randomBytes(32).toString('hex'));
    return { invite, email, passwordHash, wantsTemporary: Boolean(wantsTemporary) };
  }

  /** The account, its fields, its place and the invitation link, or nothing. */
  private async insert(person: NewPerson, context: CreateContext) {
    const { input, actorId, actor, registrar, departmentId, extras } = context;
    const { userData, email, passwordHash, invite, position } = person;
    const { organizationId, customFields, activateByIdentity } = input;
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { ...userData, email, passwordHash, ...(activateByIdentity ? { identityActivation: true } : {}) }, select: { id: true } });
      await this.services.fields.syncShiftToSchedule(tx, organizationId, user.id, userData.shift);
      const fieldChanges: FieldChange[] = await this.services.fields.applyValues(tx, { organizationId, userId: user.id, viewer: actor ? viewerOf(actor) : 'admin', input: customFields ?? {}, mode: 'create' });
      await placeNewUsers(tx, { organizationId, userIds: [user.id], departmentId, role: input.role ?? (registrar ? 'learner' : undefined), actorId, positionId: position?.id });
      // PR 507: an outside inspector gets the limits in the same transaction, so no account exists without them.
      if (extras?.inspector) await tx.externalInspector.create({ data: { organizationId, userId: user.id, visibleBlocks: extras.inspector.visible, accessUntil: extras.inspector.accessUntil, createdById: actorId } });
      const created = await tx.user.findUniqueOrThrow({ where: { id: user.id, organizationId }, select: userSelect });
      const deliverInvitation = invite ? await this.services.authService!.prepareInvitationFor({ ...created, organizationId }, actorId, tx) : undefined;
      return { created, fieldChanges, deliverInvitation };
    });
  }

  private async withTemporaryPassword<T extends CreatedPerson>(created: T, organizationId: string, actorId: string | null) {
    const issued = await this.services.authService!.issueTemporaryPasswordFor({ id: created.id, organizationId, email: created.email, firstName: created.firstName, lastName: created.lastName });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'user.temporary_password_issued',
      targetType: 'user',
      targetId: created.id,
      summary: `Issued a temporary password for ${userLabel(created)} at creation`,
      metadata: { expiresAt: issued.expiresAt.toISOString() },
    });
    return { ...created, temporaryPassword: issued };
  }

  private async withInvitation<T extends CreatedPerson>(
    created: T,
    organizationId: string,
    actorId: string | null,
    deliverInvitation: () => Promise<{ delivered: boolean }>,
  ) {
    const invitation = await deliverInvitation();
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'user.invited',
      targetType: 'user',
      targetId: created.id,
      summary: `Invited user ${created.email}`,
      metadata: { delivered: invitation.delivered },
    });
    return { ...created, invitation };
  }
}
