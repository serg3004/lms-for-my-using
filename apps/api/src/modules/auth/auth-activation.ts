import type { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { type IdentityActivationInput } from './auth.schemas.js';
import { hashPassword } from './passwords.js';
import { createInvitationToken, hashInvitationToken, invitationLifetimeMs, announceJoined } from './user-invitation.js';
import { EMPLOYEE_NUMBER_KEY, findUserIdByEmployeeNumber, namesMatch } from './employee-identity.js';
import { type ActivationQr, invalidActivationQr, lockInvitationUser, logoutAccepted } from './auth-service-types.js';
import type { AuthInvitations } from './auth-invitations.js';
import type { AuthPeople } from './auth-people.js';
import type { AuthPasswords } from './auth-passwords.js';

/** Activation by employee number and the activation codes. */
export class AuthActivation {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invitations: AuthInvitations,
    private readonly people: AuthPeople,
    private readonly passwords: AuthPasswords,
    private readonly logger: Logger,
  ) {}

  async changePersonalActivationQr(userId: string, organizationId: string, actorId: string, scope: Prisma.UserWhereInput, issue: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await this.invitations.findLockedInvitationUser(tx, userId, organizationId, scope);
      const now = new Date();
      const revoked = await tx.userInvitation.updateMany({
        where: { userId, organizationId, activationQr: true, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      if (!issue) {
        if (revoked.count) await this.recordActivationQr(tx, { organizationId, actorId }, { targetType: 'user', targetId: userId }, 'revoked');
        return null;
      }
      const employeeNumber = await tx.userFieldValue.findFirst({
        where: { userId, organizationId, field: { key: EMPLOYEE_NUMBER_KEY, archivedAt: null } },
        select: { value: true, normalizedValue: true },
      });
      if (!employeeNumber?.normalizedValue) throw new ConflictException('Employee number is required');
      const { token, hash } = createInvitationToken();
      const expiresAt = new Date(now.getTime() + invitationLifetimeMs);
      await tx.userInvitation.create({
        data: { userId, organizationId, tokenHash: hash, activationQr: true, expiresAt, createdById: actorId },
      });
      await this.recordActivationQr(tx, { organizationId, actorId }, { targetType: 'user', targetId: userId }, 'issued');
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId }, select: { firstName: true, lastName: true, middleName: true },
      });
      return { token, expiresAt, employeeNumber: employeeNumber.value, ...user };
    });
  }

  async getSharedActivationQr(organizationId: string, departmentId?: string) {
    const target = departmentId
      ? await this.prisma.department.findFirst({
          where: { id: departmentId, organizationId, status: 'active' }, select: { activationQrCode: true },
        })
      : await this.prisma.organization.findUnique({
          where: { id: organizationId }, select: { activationQrCode: true },
        });
    if (!target) throw new NotFoundException('Activation QR scope not found');
    return { token: target.activationQrCode };
  }

  async rotateSharedActivationQr(organizationId: string, actorId: string, departmentId?: string) {
    const { token } = createInvitationToken();
    return this.prisma.$transaction(async (tx) => {
      if (departmentId) {
        const changed = await tx.department.updateMany({
          where: { id: departmentId, organizationId, status: 'active' }, data: { activationQrCode: token },
        });
        if (!changed.count) throw new NotFoundException('Department not found');
      } else {
        await tx.organization.update({ where: { id: organizationId }, data: { activationQrCode: token } });
      }
      await this.recordActivationQr(tx, { organizationId, actorId }, { targetType: departmentId ? 'department' : 'organization', targetId: departmentId ?? organizationId }, 'issued');
      return { token };
    });
  }

  private recordActivationQr(
    tx: Prisma.TransactionClient,
    by: { organizationId: string; actorId: string | null },
    target: { targetType: string; targetId: string },
    event: 'issued' | 'revoked' | 'scanned' | 'activated',
  ) {
    return tx.auditLog.create({
      data: { ...by, ...target, action: `activation_qr.${event}`, summary: `Activation QR ${event}` },
    });
  }

  private async resolveActivationQr(qr: ActivationQr) {
    if (qr.kind === 'personal') {
      const invitation = await this.prisma.userInvitation.findUnique({
        where: { tokenHash: hashInvitationToken(qr.token), activationQr: true },
        select: {
          id: true, organizationId: true, userId: true, expiresAt: true, revokedAt: true, usedAt: true,
          user: { select: { status: true, deletedAt: true, organizationId: true } },
        },
      });
      if (!invitation || invitation.usedAt || invitation.revokedAt || invitation.user.deletedAt
        || invitation.user.status !== 'invited' || invitation.user.organizationId !== invitation.organizationId) throw invalidActivationQr();
      if (invitation.expiresAt <= new Date()) throw new BadRequestException({ error: { code: 'BAD_REQUEST', message: 'Activation QR expired', details: [{ code: 'ACTIVATION_QR_EXPIRED', message: 'Activation QR expired' }] } });
      return { organizationId: invitation.organizationId, userId: invitation.userId, invitationId: invitation.id, departmentId: null };
    }
    const organization = await this.prisma.organization.findUnique({
      where: { activationQrCode: qr.token, status: 'active', deletedAt: null }, select: { id: true },
    });
    if (organization) return { organizationId: organization.id, departmentId: null };
    const department = await this.prisma.department.findUnique({
      where: { activationQrCode: qr.token, status: 'active', organization: { status: 'active', deletedAt: null } },
      select: { id: true, organizationId: true },
    });
    if (!department) throw invalidActivationQr();
    return { organizationId: department.organizationId, departmentId: department.id };
  }

  async inspectActivationQr(qr: ActivationQr) {
    const context = await this.resolveActivationQr(qr);
    const organization = await this.prisma.organization.findUnique({
      where: { id: context.organizationId, status: 'active', deletedAt: null }, select: { id: true, name: true },
    });
    if (!organization) throw invalidActivationQr();
    const targetType = context.userId ? 'user' : context.departmentId ? 'department' : 'organization';
    await this.recordActivationQr(this.prisma, { organizationId: organization.id, actorId: null }, { targetType, targetId: context.userId ?? context.departmentId ?? organization.id }, 'scanned');
    return { organizationId: organization.id, organizationName: organization.name };
  }

  /**
   * PR 501: public activation for a person without a mailbox. Organization, employee number and the full name must match the
   * card of an `invited` user the administrator allowed to activate this way. Whatever is wrong (organization, number, name,
   * status, no permission, a number shared by several people) the answer is the same "data not found", so nothing here tells an
   * outsider whether a person exists. The password follows the organization policy; the audit entry carries no password.
   */
  async activateByIdentity(input: IdentityActivationInput) {
    const notFound = () => new BadRequestException('Data not found');
    const qr = input.qr ? await this.resolveActivationQr(input.qr) : undefined;
    const organizationId = await this.people.resolveLoginOrganizationId(input.organizationId).catch(() => null);
    const userId = organizationId && await findUserIdByEmployeeNumber(this.prisma, organizationId, input.employeeNumber);
    if (!organizationId || !userId || (qr && (qr.organizationId !== organizationId || (qr.userId && qr.userId !== userId)))) throw notFound();
    const eligible = {
      id: userId, organizationId, status: 'invited' as const, deletedAt: null,
      ...(!qr?.invitationId ? { identityActivation: true } : {}),
      ...(qr ? { organization: { status: 'active' as const, deletedAt: null } } : {}),
    };
    const user = await this.prisma.user.findFirst({
      where: eligible,
      select: { id: true, organizationId: true, email: true, firstName: true, lastName: true, middleName: true, passwordHash: true },
    });
    if (!user || !namesMatch(user, input, true)) throw notFound();
    await this.passwords.assertPasswordAllowed(user, input.password, { checkReuse: false });
    const passwordHash = await hashPassword(input.password);

    await this.prisma.$transaction(async (transaction) => {
      await lockInvitationUser(transaction, user.id, organizationId);
      if (qr?.invitationId) {
        const now = new Date();
        const consumed = await transaction.userInvitation.updateMany({
          where: { id: qr.invitationId, usedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { usedAt: now },
        });
        if (!consumed.count) throw invalidActivationQr();
      } else if (input.qr && qr) {
        const code = input.qr.token;
        const rows = qr.departmentId
          ? await transaction.$queryRaw<Array<{ id: string }>>`SELECT id FROM departments WHERE id = ${qr.departmentId}::uuid AND status = 'active' AND activation_qr_code = ${code} FOR SHARE`
          : await transaction.$queryRaw<Array<{ id: string }>>`SELECT id FROM organizations WHERE id = ${organizationId}::uuid AND status = 'active' AND activation_qr_code = ${code} FOR SHARE`;
        if (!rows.length) throw invalidActivationQr();
      }
      // Only one activation wins; the state is checked again under the row lock.
      const changed = await transaction.user.updateMany({
        where: eligible,
        data: { passwordHash, passwordChangedAt: new Date(), status: 'active', identityActivation: false, mustChangePassword: false, temporaryPasswordExpiresAt: null, temporaryPasswordUsedAt: null },
      });
      if (changed.count !== 1) throw notFound();
      if (qr) {
        await transaction.userInvitation.updateMany({
          where: { userId, organizationId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() },
        });
        await this.recordActivationQr(transaction, { organizationId, actorId: user.id }, { targetType: 'user', targetId: user.id }, 'activated');
        return;
      }
      await transaction.auditLog.create({
        data: {
          organizationId, actorId: user.id, action: 'user.identity_activated', targetType: 'user', targetId: user.id,
          summary: 'The person confirmed their employee number and name and set a password',
        },
      });
    });
    return announceJoined(this.prisma, this.logger, user, logoutAccepted);
  }
}
