import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { assertPasswordPolicy, defaultPasswordPolicy } from '../../common/password-policy.js';
import { hashPassword, type CurrentUser } from '../auth/public.js';
import { UploadService } from '../upload/public.js';
import { assertRegistrationOpen, ownerOrigin } from './new-organization.js';
import { OrganizationFeatureSwitches } from './organization-features.js';
import { OrganizationPolicies } from './organization-policies.js';
import { OrganizationThemes } from './organization-theme.js';
import type { StartBackgroundPage } from './organizations.schemas.js';
import { BadgePolicyInput, CreateOrganizationInput, LoginProtectionInput, OrganizationFeaturesInput, PasswordPolicyInput, QrLoginPolicyInput, RegisterOrganizationInput, SecurityPolicyInput, ThemeSettingsInput, VoicePolicyInput } from './organizations.schemas.js';

const organizationSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  plan: true,
  createdAt: true,
  updatedAt: true,
} as const;

const firstAdminSelect = {
  id: true,
  organizationId: true,
  email: true,
  firstName: true,
  lastName: true,
  middleName: true,
  position: true,
  shift: true,
  phone: true,
  status: true,
  locale: true,
  timezone: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class OrganizationsService {
  private readonly features: OrganizationFeatureSwitches;
  private readonly policies: OrganizationPolicies;
  private readonly themes: OrganizationThemes;

  constructor(
    private readonly prisma: PrismaService,
    uploadService: UploadService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {
    this.features = new OrganizationFeatureSwitches(prisma, auditLog);
    this.policies = new OrganizationPolicies(prisma, auditLog);
    this.themes = new OrganizationThemes(prisma, uploadService, auditLog);
  }

  async listOrganizations(organizationId: string) {
    return this.prisma.organization.findMany({
      where: {
        id: organizationId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 1,
      select: organizationSelect,
    });
  }

  async getOrganization(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: {
        id: organizationId,
        deletedAt: null,
      },
      select: organizationSelect,
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization;
  }

  async createOrganization(input: CreateOrganizationInput, actor: CurrentUser) {
    const origin = await ownerOrigin(this.prisma, actor);
    await this.ensureOrganizationSlugIsAvailable(input.slug);

    return this.prisma.organization.create({ data: { ...input, ...origin }, select: organizationSelect });
  }

  async registerOrganization(input: RegisterOrganizationInput) {
    assertRegistrationOpen();
    await this.ensureOrganizationSlugIsAvailable(input.organization.slug);
    await this.ensureAdminEmailIsAvailable(input.admin.email);

    const { password, ...adminData } = input.admin;
    // A new organization starts with the default policy.
    assertPasswordPolicy(password, defaultPasswordPolicy, input.admin);
    const passwordHash = await hashPassword(password);

    const [organization, admin] = await this.prisma.$transaction(async (transaction) => {
      // Stage 27.21: every new organization is the first space of its own account, and its first administrator is the account owner.
      const account = await transaction.account.create({ data: { name: input.organization.name }, select: { id: true } });
      const identity = await transaction.accountIdentity.create({ data: { accountId: account.id, isOwner: true }, select: { id: true } });
      const organization = await transaction.organization.create({
        data: { ...input.organization, accountId: account.id },
        select: organizationSelect,
      });

      const admin = await transaction.user.create({
        data: {
          ...adminData,
          organizationId: organization.id,
          passwordHash,
          accountIdentityId: identity.id,
        },
        select: firstAdminSelect,
      });

      await transaction.membership.create({
        data: {
          organizationId: organization.id,
          userId: admin.id,
          role: 'admin',
        },
        select: { id: true },
      });

      return [organization, admin] as const;
    });

    return {
      organization,
      admin,
    };
  }

  getFeatures(organizationId: string) {
    return this.features.getFeatures(organizationId);
  }

  updateFeatures(organizationId: string, input: OrganizationFeaturesInput, actorId: string | null = null) {
    return this.features.updateFeatures(organizationId, input, actorId);
  }

  getPasswordPolicy(organizationId: string) {
    return this.policies.getPasswordPolicy(organizationId);
  }

  /** Stricter or looser, the new policy applies to passwords set from now on; existing passwords are not touched. */
  updatePasswordPolicy(organizationId: string, input: PasswordPolicyInput, actorId: string | null = null) {
    return this.policies.updatePasswordPolicy(organizationId, input, actorId);
  }

  getSecurityPolicy(organizationId: string) {
    return this.policies.getSecurityPolicy(organizationId);
  }

  /**
   * Stage 27.19: the administrator who saves the allowed addresses must still be able to sign in afterwards, so a list that does
   * not contain the address of this very request is refused.
   */
  updateSecurityPolicy(organizationId: string, input: SecurityPolicyInput, actorId: string | null = null, actorIp: string | undefined = undefined) {
    return this.policies.updateSecurityPolicy(organizationId, input, actorId, actorIp);
  }

  /** Stage 27.19: the sign-in journal of the whole organization, newest first; `outcome` narrows it, `limit` caps it. */
  listLoginEvents(organizationId: string, query: { outcome?: string | undefined; limit?: number | undefined }) {
    return this.policies.listLoginEvents(organizationId, query);
  }

  /** Stage 27.19: ends every session of every other person in the organization; the caller's own sessions stay. */
  revokeAllSessions(organizationId: string, actorId: string) {
    return this.policies.revokeAllSessions(organizationId, actorId);
  }

  getQrLoginPolicy(organizationId: string) {
    return this.policies.getQrLoginPolicy(organizationId);
  }

  /** PR 505: applies to the next request; sessions already opened by QR end at their own term (or when the person ends them). */
  updateQrLoginPolicy(organizationId: string, input: QrLoginPolicyInput, actorId: string | null = null) {
    return this.policies.updateQrLoginPolicy(organizationId, input, actorId);
  }

  getBadgePolicy(organizationId: string) {
    return this.policies.getBadgePolicy(organizationId);
  }

  /** PR 506: applies to the next scan; open kiosk sessions keep their idle time until they renew. */
  updateBadgePolicy(organizationId: string, input: BadgePolicyInput, actorId: string | null = null) {
    return this.policies.updateBadgePolicy(organizationId, input, actorId);
  }

  getVoicePolicy(organizationId: string) {
    return this.policies.getVoicePolicy(organizationId);
  }

  /**
   * PR 511: applies to the next recording; saved recordings stay. The write only succeeds against the version the
   * administrator saw, so two administrators cannot overwrite each other unnoticed (409).
   */
  updateVoicePolicy(organizationId: string, input: VoicePolicyInput, actorId: string | null = null) {
    return this.policies.updateVoicePolicy(organizationId, input, actorId);
  }

  getLoginProtection(organizationId: string) {
    return this.policies.getLoginProtection(organizationId);
  }

  /** PR 493: new limits apply to the next failed attempt; accounts that are already locked keep their lock until an administrator lifts it. */
  updateLoginProtection(organizationId: string, input: LoginProtectionInput, actorId: string | null = null) {
    return this.policies.updateLoginProtection(organizationId, input, actorId);
  }

  getThemeSettings(organizationId: string) {
    return this.themes.getThemeSettings(organizationId);
  }

  updateThemeSettings(organizationId: string, themeSettings: ThemeSettingsInput, actorId: string | null = null) {
    return this.themes.updateThemeSettings(organizationId, themeSettings, actorId);
  }

  uploadLogo(organizationId: string, file: Express.Multer.File) {
    return this.themes.uploadLogo(organizationId, file);
  }

  /** Public, no sign-in: only the addresses of the start-page pictures of one organization (by id or short name) and the dimming. Nothing else of the theme. */
  getPublicStartPages(organizationIdOrSlug: string) {
    return this.themes.getPublicStartPages(organizationIdOrSlug);
  }

  uploadStartBackground(organizationId: string, page: StartBackgroundPage, file: Express.Multer.File) {
    return this.themes.uploadStartBackground(organizationId, page, file);
  }

  removeStartBackground(organizationId: string, page: StartBackgroundPage) {
    return this.themes.removeStartBackground(organizationId, page);
  }

  updateStartBackgroundDim(organizationId: string, dim: number) {
    return this.themes.updateStartBackgroundDim(organizationId, dim);
  }

  resetThemeSettings(organizationId: string, actorId: string | null = null) {
    return this.themes.resetThemeSettings(organizationId, actorId);
  }

  private async ensureOrganizationSlugIsAvailable(slug: string) {
    const existingOrganization = await this.prisma.organization.findFirst({
      where: {
        slug,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existingOrganization) {
      throw new ConflictException('Organization slug already exists');
    }
  }

  private async ensureAdminEmailIsAvailable(email: string) {
    const existingUser = await this.prisma.user.findFirst({
      where: {
        email,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('Admin email already exists');
    }
  }
}
