import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { currentUserSelect } from './current-user-record.js';
import { LoginJournal } from './login-journal.js';
import { TwoFactor } from './two-factor-login.js';
import { LoginLockout } from './login-lockout.js';
import { Badges } from './badge.js';
import { QrLogin } from './qr-login.js';
import { ViewAs } from './view-as.js';
import { PasswordResetDelivery } from './password-reset.js';
import { AuthPeople } from './auth-people.js';
import { AuthSessions } from './auth-sessions.js';
import { AuthSelf } from './auth-self.js';
import { AuthPasswords } from './auth-passwords.js';
import { AuthPasswordLogin } from './auth-password-login.js';
import { AuthInvitations } from './auth-invitations.js';
import { AuthActivation } from './auth-activation.js';
import { AuthSecondFactor } from './auth-second-factor.js';
import { AuthCards } from './auth-cards.js';


@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly passwordResetDelivery?: PasswordResetDelivery,
  ) {
    this.lockout = new LoginLockout(prisma);
    this.journal = new LoginJournal(prisma);
    this.qr = new QrLogin(prisma);
    this.badges = new Badges(prisma);
    this.twoFactor = new TwoFactor(prisma);
    this.people = new AuthPeople(prisma);
    this.viewAs = new ViewAs(prisma, async (id, organizationId) => {
      const record = await prisma.user.findFirst({ where: { id, organizationId, deletedAt: null, status: { not: 'archived' } }, select: currentUserSelect });
      return record ? this.people.withRoles(record) : null;
    });
    this.sessions = new AuthSessions(prisma, this.journal, this.people);
    this.self = new AuthSelf(this.viewAs, this.sessions, this.people, prisma);
    this.passwords = new AuthPasswords(prisma, this.sessions, this.people, passwordResetDelivery, this.logger);
    this.passwordLogin = new AuthPasswordLogin(prisma, this.people, this.twoFactor, this.sessions, { lockout: this.lockout, journal: this.journal });
    this.invitations = new AuthInvitations(prisma, this.logger, this.passwords);
    this.activation = new AuthActivation(prisma, this.invitations, this.people, this.passwords, this.logger);
    this.secondFactor = new AuthSecondFactor(prisma, this.people, this.twoFactor, this.sessions, { lockout: this.lockout, journal: this.journal, passwords: this.passwords });
    this.cards = new AuthCards(prisma, this.people, this.sessions, this.journal, { qr: this.qr, badges: this.badges });
  }

  private readonly logger = new Logger(AuthService.name);
  private readonly lockout: LoginLockout;
  private readonly journal: LoginJournal;
  private readonly qr: QrLogin;
  private readonly badges: Badges;
  private readonly twoFactor: TwoFactor;
  private readonly viewAs: ViewAs;
  private readonly people: AuthPeople;
  private readonly sessions: AuthSessions;
  private readonly self: AuthSelf;
  private readonly passwords: AuthPasswords;
  private readonly passwordLogin: AuthPasswordLogin;
  private readonly invitations: AuthInvitations;
  private readonly activation: AuthActivation;
  private readonly secondFactor: AuthSecondFactor;
  private readonly cards: AuthCards;

  // ---- Finding the person behind a sign-in and what they are allowed to be. ----
  findActiveUserByLoginIdentity(...args: Parameters<AuthPeople['findActiveUserByLoginIdentity']>) { return this.people.findActiveUserByLoginIdentity(...args); }
  findActiveUserByCurrentUserClaims(...args: Parameters<AuthPeople['findActiveUserByCurrentUserClaims']>) { return this.people.findActiveUserByCurrentUserClaims(...args); }
  resolveLoginOrganizationId(...args: Parameters<AuthPeople['resolveLoginOrganizationId']>) { return this.people.resolveLoginOrganizationId(...args); }
  assertIpAllowed(...args: Parameters<AuthPeople['assertIpAllowed']>) { return this.people.assertIpAllowed(...args); }

  // ---- Opening, checking, renewing and ending sessions. ----
  logout(...args: Parameters<AuthSessions['logout']>) { return this.sessions.logout(...args); }
  refreshSession(...args: Parameters<AuthSessions['refreshSession']>) { return this.sessions.refreshSession(...args); }
  switchOrganization(...args: Parameters<AuthSessions['switchOrganization']>) { return this.sessions.switchOrganization(...args); }
  listOwnSessions(...args: Parameters<AuthSessions['listOwnSessions']>) { return this.sessions.listOwnSessions(...args); }
  revokeOwnSession(...args: Parameters<AuthSessions['revokeOwnSession']>) { return this.sessions.revokeOwnSession(...args); }

  // ---- Who is signed in now, their preferences and looking at the app as someone else. ----
  getCurrentUser(...args: Parameters<AuthSelf['getCurrentUser']>) { return this.self.getCurrentUser(...args); }
  startViewAs(...args: Parameters<AuthSelf['startViewAs']>) { return this.self.startViewAs(...args); }
  endViewAs(...args: Parameters<AuthSelf['endViewAs']>) { return this.self.endViewAs(...args); }
  updatePreferences(...args: Parameters<AuthSelf['updatePreferences']>) { return this.self.updatePreferences(...args); }

  // ---- Setting, resetting and changing passwords. ----
  passwordExpiry(...args: Parameters<AuthPasswords['passwordExpiry']>) { return this.passwords.passwordExpiry(...args); }
  requestPasswordReset(...args: Parameters<AuthPasswords['requestPasswordReset']>) { return this.passwords.requestPasswordReset(...args); }
  issuePasswordResetFor(...args: Parameters<AuthPasswords['issuePasswordResetFor']>) { return this.passwords.issuePasswordResetFor(...args); }
  issueTemporaryPasswordFor(...args: Parameters<AuthPasswords['issueTemporaryPasswordFor']>) { return this.passwords.issueTemporaryPasswordFor(...args); }
  confirmPasswordReset(...args: Parameters<AuthPasswords['confirmPasswordReset']>) { return this.passwords.confirmPasswordReset(...args); }
  changePassword(...args: Parameters<AuthPasswords['changePassword']>) { return this.passwords.changePassword(...args); }

  // ---- Signing in with a password or a proved address. ----
  validateLogin(...args: Parameters<AuthPasswordLogin['validateLogin']>) { return this.passwordLogin.validateLogin(...args); }
  validateEmployeeLogin(...args: Parameters<AuthPasswordLogin['validateEmployeeLogin']>) { return this.passwordLogin.validateEmployeeLogin(...args); }
  login(...args: Parameters<AuthPasswordLogin['login']>) { return this.passwordLogin.login(...args); }
  signInByProvedEmail(...args: Parameters<AuthPasswordLogin['signInByProvedEmail']>) { return this.passwordLogin.signInByProvedEmail(...args); }

  // ---- Invitations: sending, changing and accepting. ----
  issueInvitationFor(...args: Parameters<AuthInvitations['issueInvitationFor']>) { return this.invitations.issueInvitationFor(...args); }
  sendInvitation(...args: Parameters<AuthInvitations['sendInvitation']>) { return this.invitations.sendInvitation(...args); }
  prepareInvitationFor(...args: Parameters<AuthInvitations['prepareInvitationFor']>) { return this.invitations.prepareInvitationFor(...args); }
  changeInvitation(...args: Parameters<AuthInvitations['changeInvitation']>) { return this.invitations.changeInvitation(...args); }
  acceptInvitation(...args: Parameters<AuthInvitations['acceptInvitation']>) { return this.invitations.acceptInvitation(...args); }

  // ---- Activation by employee number and the activation codes. ----
  changePersonalActivationQr(...args: Parameters<AuthActivation['changePersonalActivationQr']>) { return this.activation.changePersonalActivationQr(...args); }
  getSharedActivationQr(...args: Parameters<AuthActivation['getSharedActivationQr']>) { return this.activation.getSharedActivationQr(...args); }
  rotateSharedActivationQr(...args: Parameters<AuthActivation['rotateSharedActivationQr']>) { return this.activation.rotateSharedActivationQr(...args); }
  inspectActivationQr(...args: Parameters<AuthActivation['inspectActivationQr']>) { return this.activation.inspectActivationQr(...args); }
  activateByIdentity(...args: Parameters<AuthActivation['activateByIdentity']>) { return this.activation.activateByIdentity(...args); }

  // ---- The second sign-in factor. ----
  loginWithCode(...args: Parameters<AuthSecondFactor['loginWithCode']>) { return this.secondFactor.loginWithCode(...args); }
  twoFactorSetupStart(...args: Parameters<AuthSecondFactor['twoFactorSetupStart']>) { return this.secondFactor.twoFactorSetupStart(...args); }
  twoFactorSetupFinish(...args: Parameters<AuthSecondFactor['twoFactorSetupFinish']>) { return this.secondFactor.twoFactorSetupFinish(...args); }
  twoFactorStatus(...args: Parameters<AuthSecondFactor['twoFactorStatus']>) { return this.secondFactor.twoFactorStatus(...args); }
  twoFactorEnrollStart(...args: Parameters<AuthSecondFactor['twoFactorEnrollStart']>) { return this.secondFactor.twoFactorEnrollStart(...args); }
  twoFactorEnrollFinish(...args: Parameters<AuthSecondFactor['twoFactorEnrollFinish']>) { return this.secondFactor.twoFactorEnrollFinish(...args); }
  twoFactorDisable(...args: Parameters<AuthSecondFactor['twoFactorDisable']>) { return this.secondFactor.twoFactorDisable(...args); }
  twoFactorNewRecoveryCodes(...args: Parameters<AuthSecondFactor['twoFactorNewRecoveryCodes']>) { return this.secondFactor.twoFactorNewRecoveryCodes(...args); }
  resetTwoFactor(...args: Parameters<AuthSecondFactor['resetTwoFactor']>) { return this.secondFactor.resetTwoFactor(...args); }

  // ---- Signing in by a QR code or a badge. ----
  qrStart(...args: Parameters<AuthCards['qrStart']>) { return this.cards.qrStart(...args); }
  qrStatus(...args: Parameters<AuthCards['qrStatus']>) { return this.cards.qrStatus(...args); }
  qrInspect(...args: Parameters<AuthCards['qrInspect']>) { return this.cards.qrInspect(...args); }
  qrDecide(...args: Parameters<AuthCards['qrDecide']>) { return this.cards.qrDecide(...args); }
  badgeLogin(...args: Parameters<AuthCards['badgeLogin']>) { return this.cards.badgeLogin(...args); }
  ownBadgeState(...args: Parameters<AuthCards['ownBadgeState']>) { return this.cards.ownBadgeState(...args); }
  reportOwnBadgeLost(...args: Parameters<AuthCards['reportOwnBadgeLost']>) { return this.cards.reportOwnBadgeLost(...args); }
  changeOwnBadgePin(...args: Parameters<AuthCards['changeOwnBadgePin']>) { return this.cards.changeOwnBadgePin(...args); }
  issueBadge(...args: Parameters<AuthCards['issueBadge']>) { return this.cards.issueBadge(...args); }
  revokeBadge(...args: Parameters<AuthCards['revokeBadge']>) { return this.cards.revokeBadge(...args); }
  resetBadgePin(...args: Parameters<AuthCards['resetBadgePin']>) { return this.cards.resetBadgePin(...args); }
  badgeStateFor(...args: Parameters<AuthCards['badgeStateFor']>) { return this.cards.badgeStateFor(...args); }
}
