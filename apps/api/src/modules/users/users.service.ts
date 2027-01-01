import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { AuthService } from '../auth/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { UserFieldsService } from '../user-fields/public.js';
import { TelegramDeliveryService } from './telegram-delivery.service.js';
import { UserRegistrarAccess } from './user-registrar-access.js';
import { UserEntryChecks } from './user-entry-checks.js';
import { UserDirectory } from './user-directory.js';
import { UserSignInAccess } from './user-sign-in-access.js';
import { UserLinks } from './user-links.js';
import { UserCreating } from './user-creating.js';
import { UserBulkCreating } from './user-bulk-creating.js';
import { UserImporting } from './user-importing.js';
import { UserUpdating } from './user-updating.js';
import { UserStatusChanges } from './user-status-changes.js';
import { UserAccountSecurity } from './user-account-security.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly authService?: AuthService,
    private readonly fields: UserFieldsService = new UserFieldsService(prisma, auditLog),
    private readonly telegram?: TelegramDeliveryService,
  ) {
    this.registrars = new UserRegistrarAccess(prisma);
    this.invitationScope = new OrganizationAccessScopeService(prisma, teamScope);
    this.checks = new UserEntryChecks(this.registrars, prisma);
    this.directory = new UserDirectory(this.registrars, fields, prisma, teamScope, this.invitationScope);
    this.signInAccess = new UserSignInAccess(authService, this.invitationScope);
    this.links = new UserLinks(prisma, auditLog, this.registrars, { teamScope, invitationScope: this.invitationScope }, { telegram, directory: this.directory });
    this.creating = new UserCreating(this.checks, this.registrars, prisma, auditLog, { authService, fields, directory: this.directory });
    this.bulkCreating = new UserBulkCreating(this.checks, this.registrars, prisma, auditLog, fields);
    this.importing = new UserImporting(this.checks, this.registrars, prisma, auditLog, { fields, authService });
    this.updating = new UserUpdating(prisma, this.registrars, auditLog, this.checks, { teamScope, fields, directory: this.directory });
    this.status = new UserStatusChanges(this.registrars, prisma, teamScope, authService, auditLog);
    this.security = new UserAccountSecurity(this.registrars, prisma, teamScope, authService, auditLog);
  }

  private readonly registrars: UserRegistrarAccess;
  private readonly invitationScope: OrganizationAccessScopeService;
  private readonly checks: UserEntryChecks;
  private readonly directory: UserDirectory;
  private readonly signInAccess: UserSignInAccess;
  private readonly links: UserLinks;
  private readonly creating: UserCreating;
  private readonly bulkCreating: UserBulkCreating;
  private readonly importing: UserImporting;
  private readonly updating: UserUpdating;
  private readonly status: UserStatusChanges;
  private readonly security: UserAccountSecurity;

  // ---- What has to hold before people are added: the organization, the place and free addresses. ----

  // ---- Reading people the caller may see. ----
  listWhere(...args: Parameters<UserDirectory['listWhere']>) { return this.directory.listWhere(...args); }
  listUsers(...args: Parameters<UserDirectory['listUsers']>) { return this.directory.listUsers(...args); }
  listInvitations(...args: Parameters<UserDirectory['listInvitations']>) { return this.directory.listInvitations(...args); }
  getUser(...args: Parameters<UserDirectory['getUser']>) { return this.directory.getUser(...args); }

  // ---- Invitations, activation codes and badges. ----
  getSharedActivationQr(...args: Parameters<UserSignInAccess['getSharedActivationQr']>) { return this.signInAccess.getSharedActivationQr(...args); }
  rotateSharedActivationQr(...args: Parameters<UserSignInAccess['rotateSharedActivationQr']>) { return this.signInAccess.rotateSharedActivationQr(...args); }
  revokePersonalActivationQr(...args: Parameters<UserSignInAccess['revokePersonalActivationQr']>) { return this.signInAccess.revokePersonalActivationQr(...args); }
  issuePersonalActivationQrs(...args: Parameters<UserSignInAccess['issuePersonalActivationQrs']>) { return this.signInAccess.issuePersonalActivationQrs(...args); }
  issueBadges(...args: Parameters<UserSignInAccess['issueBadges']>) { return this.signInAccess.issueBadges(...args); }
  badgeState(...args: Parameters<UserSignInAccess['badgeState']>) { return this.signInAccess.badgeState(...args); }
  revokeBadge(...args: Parameters<UserSignInAccess['revokeBadge']>) { return this.signInAccess.revokeBadge(...args); }
  resetBadgePin(...args: Parameters<UserSignInAccess['resetBadgePin']>) { return this.signInAccess.resetBadgePin(...args); }
  resendInvitation(...args: Parameters<UserSignInAccess['resendInvitation']>) { return this.signInAccess.resendInvitation(...args); }
  resendInvitations(...args: Parameters<UserSignInAccess['resendInvitations']>) { return this.signInAccess.resendInvitations(...args); }
  changeInvitation(...args: Parameters<UserSignInAccess['changeInvitation']>) { return this.signInAccess.changeInvitation(...args); }

  // ---- Sending a link to people by mail or Telegram. ----
  telegramStatus(...args: Parameters<UserLinks['telegramStatus']>) { return this.links.telegramStatus(...args); }
  telegramHistory(...args: Parameters<UserLinks['telegramHistory']>) { return this.links.telegramHistory(...args); }
  sendToTelegram(...args: Parameters<UserLinks['sendToTelegram']>) { return this.links.sendToTelegram(...args); }
  sendLink(...args: Parameters<UserLinks['sendLink']>) { return this.links.sendLink(...args); }

  // ---- Adding one person or a batch. ----
  createUser(...args: Parameters<UserCreating['createUser']>) { return this.creating.createUser(...args); }
  createBulkUsers(...args: Parameters<UserBulkCreating['createBulkUsers']>) { return this.bulkCreating.createBulkUsers(...args); }

  // ---- Adding people from a file. ----
  importUsers(...args: Parameters<UserImporting['importUsers']>) { return this.importing.importUsers(...args); }

  // ---- Changing a person's data. ----
  updateUser(...args: Parameters<UserUpdating['updateUser']>) { return this.updating.updateUser(...args); }

  // ---- Blocking, archiving and what it touches. ----
  updateUserStatus(...args: Parameters<UserStatusChanges['updateUserStatus']>) { return this.status.updateUserStatus(...args); }
  isLastActiveAdmin(...args: Parameters<UserStatusChanges['isLastActiveAdmin']>) { return this.status.isLastActiveAdmin(...args); }
  getObserverSessionImpact(...args: Parameters<UserStatusChanges['getObserverSessionImpact']>) { return this.status.getObserverSessionImpact(...args); }

  // ---- Passwords, locks, sessions and the second factor of a person. ----
  resetUserPassword(...args: Parameters<UserAccountSecurity['resetUserPassword']>) { return this.security.resetUserPassword(...args); }
  listLockedUsers(...args: Parameters<UserAccountSecurity['listLockedUsers']>) { return this.security.listLockedUsers(...args); }
  unlockUser(...args: Parameters<UserAccountSecurity['unlockUser']>) { return this.security.unlockUser(...args); }
  getLoginHistory(...args: Parameters<UserAccountSecurity['getLoginHistory']>) { return this.security.getLoginHistory(...args); }
  resetTwoFactor(...args: Parameters<UserAccountSecurity['resetTwoFactor']>) { return this.security.resetTwoFactor(...args); }
  revokeUserSession(...args: Parameters<UserAccountSecurity['revokeUserSession']>) { return this.security.revokeUserSession(...args); }
  revokeAllUserSessions(...args: Parameters<UserAccountSecurity['revokeAllUserSessions']>) { return this.security.revokeAllUserSessions(...args); }
  issueTemporaryPassword(...args: Parameters<UserAccountSecurity['issueTemporaryPassword']>) { return this.security.issueTemporaryPassword(...args); }
}
