import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogService } from '../audit-log/public.js';
import type { UploadService } from '../upload/public.js';
import type { StartBackgroundPage, ThemeSettingsInput } from './organizations.schemas.js';

type StoredBackground = { objectKey: string; mimeType: string };
type StoredStartBackgrounds = Partial<Record<StartBackgroundPage, StoredBackground>> & { dim?: number };
/** Reads and replaces one page by fixed property names only, never by a name that arrives with the request. */
function pickBackground(current: StoredStartBackgrounds, page: StartBackgroundPage): StoredBackground | undefined {
  switch (page) {
    case 'all': return current.all;
    case 'login': return current.login;
    case 'activate': return current.activate;
    case 'badge': return current.badge;
  }
}

function replaceBackground(current: StoredStartBackgrounds, page: StartBackgroundPage, value: StoredBackground | undefined): StoredStartBackgrounds {
  const keep = (key: StartBackgroundPage) => (page === key ? value : current[key]);
  const next: StoredStartBackgrounds = {};
  const all = keep('all');
  const login = keep('login');
  const activate = keep('activate');
  const badge = keep('badge');
  if (all) next.all = all;
  if (login) next.login = login;
  if (activate) next.activate = activate;
  if (badge) next.badge = badge;
  if (current.dim !== undefined) next.dim = current.dim;
  return next;
}

type StoredThemeSettings = Partial<ThemeSettingsInput> & { logoObjectKey?: string; logoMimeType?: string; startBackgrounds?: StoredStartBackgrounds };

const DEFAULT_BACKGROUND_DIM = 45;
const START_PAGES = ['login', 'activate', 'badge'] as const;

/** The look of one organization: theme settings, the logo and the pictures of the start pages. */
export class OrganizationThemes {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
    private readonly auditLog: AuditLogService,
  ) {}

  async getThemeSettings(organizationId: string) {
    const themeSettings = await this.findRawThemeSettings(organizationId);

    return { themeSettings: await this.withResolvedLogoUrl(themeSettings) };
  }

  async updateThemeSettings(organizationId: string, themeSettings: ThemeSettingsInput, actorId: string | null = null) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;

    const updated = await this.prisma.organizationTheme.upsert({
      where: { organizationId },
      create: {
        organizationId,
        settings: this.withStartBackgrounds(themeSettings, existing?.startBackgrounds),
        logoObjectKey: existing?.logoObjectKey,
        logoMimeType: existing?.logoMimeType,
      },
      update: { settings: this.withStartBackgrounds(themeSettings, existing?.startBackgrounds) },
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'organization.theme_updated',
      targetType: 'organization',
      targetId: organizationId,
      summary: 'Updated organization theme settings',
    });

    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  async uploadLogo(organizationId: string, file: Express.Multer.File) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const previousLogoObjectKey = existing?.logoObjectKey;

    const logoObjectKey = await this.uploadService.uploadOrganizationLogo(file, organizationId);

    const updated = await this.prisma.organizationTheme.upsert({
      where: { organizationId },
      create: {
        organizationId,
        settings: this.settingsDocument(existing),
        logoObjectKey,
        logoMimeType: file.mimetype,
      },
      update: { logoObjectKey, logoMimeType: file.mimetype },
    });

    if (previousLogoObjectKey) {
      await this.uploadService.deleteObject(previousLogoObjectKey).catch(() => undefined);
    }

    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  /** Public, no sign-in: only the addresses of the start-page pictures of one organization (by id or short name) and the dimming. Nothing else of the theme. */
  async getPublicStartPages(organizationIdOrSlug: string) {
    const key = organizationIdOrSlug.trim().toLowerCase();
    const where = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(key) ? { id: key } : { slug: key };
    const organization = await this.prisma.organization.findFirst({ where: { ...where, deletedAt: null }, select: { theme: true } });
    const stored = ((organization?.theme?.settings ?? {}) as StoredThemeSettings).startBackgrounds;
    return this.resolveStartBackgrounds(stored);
  }

  async uploadStartBackground(organizationId: string, page: StartBackgroundPage, file: Express.Multer.File) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const current: StoredStartBackgrounds = existing?.startBackgrounds ?? {};
    const previous = pickBackground(current, page);

    const objectKey = await this.uploadService.uploadOrganizationBackground(file, organizationId);
    const updated = await this.saveStartBackgrounds(organizationId, existing, replaceBackground(current, page, { objectKey, mimeType: file.mimetype }));

    if (previous) await this.uploadService.deleteObject(previous.objectKey).catch(() => undefined);
    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  async removeStartBackground(organizationId: string, page: StartBackgroundPage) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const current: StoredStartBackgrounds = existing?.startBackgrounds ?? {};
    const previous = pickBackground(current, page);
    if (!previous) return { themeSettings: await this.withResolvedLogoUrl(existing as unknown as Prisma.JsonValue) };

    const updated = await this.saveStartBackgrounds(organizationId, existing, replaceBackground(current, page, undefined));
    await this.uploadService.deleteObject(previous.objectKey).catch(() => undefined);
    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  async updateStartBackgroundDim(organizationId: string, dim: number) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;
    const updated = await this.saveStartBackgrounds(organizationId, existing, { ...(existing?.startBackgrounds ?? {}), dim });
    return { themeSettings: await this.withResolvedLogoUrl(this.toStoredThemeSettings(updated)) };
  }

  private saveStartBackgrounds(organizationId: string, existing: StoredThemeSettings | null, backgrounds: StoredStartBackgrounds) {
    const settings = this.withStartBackgrounds(this.settingsDocument(existing) as Partial<ThemeSettingsInput>, backgrounds);
    return this.prisma.organizationTheme.upsert({
      where: { organizationId },
      create: { organizationId, settings, logoObjectKey: existing?.logoObjectKey, logoMimeType: existing?.logoMimeType },
      update: { settings },
    });
  }

  private withStartBackgrounds(settings: Partial<ThemeSettingsInput>, backgrounds: StoredStartBackgrounds | undefined): Prisma.InputJsonValue {
    const clean = { ...settings } as Record<string, unknown>;
    delete clean['startBackgrounds'];
    const hasPicture = backgrounds && (['all', ...START_PAGES] as const).some((page) => backgrounds[page]);
    return (hasPicture || backgrounds?.dim !== undefined ? { ...clean, startBackgrounds: backgrounds } : clean) as Prisma.InputJsonValue;
  }

  private async resolveStartBackgrounds(stored: StoredStartBackgrounds | undefined, fallbackToAll = true) {
    const url = async (page: StartBackgroundPage) => {
      const picture = stored?.[page];
      return picture ? this.uploadService.getInlinePresignedUrl(picture.objectKey, picture.mimeType) : null;
    };
    const all = await url('all');
    const [login, activate, badge] = await Promise.all(START_PAGES.map(async (page) => (await url(page)) ?? (fallbackToAll ? all : null)));
    return { login, activate, badge, all, dim: stored?.dim ?? DEFAULT_BACKGROUND_DIM };
  }

  async resetThemeSettings(organizationId: string, actorId: string | null = null) {
    const existing = (await this.findRawThemeSettings(organizationId)) as StoredThemeSettings | null;

    for (const picture of Object.values(existing?.startBackgrounds ?? {})) {
      if (typeof picture === 'object' && picture) await this.uploadService.deleteObject(picture.objectKey).catch(() => undefined);
    }

    if (existing?.logoObjectKey) {
      await this.uploadService.deleteObject(existing.logoObjectKey).catch(() => undefined);
    }

    await this.prisma.organizationTheme.deleteMany({ where: { organizationId } });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'organization.theme_reset',
      targetType: 'organization',
      targetId: organizationId,
      summary: 'Reset organization theme settings to defaults',
    });

    return { themeSettings: null };
  }

  private async findRawThemeSettings(organizationId: string): Promise<Prisma.JsonValue | null> {
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { theme: true },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization.theme ? (this.toStoredThemeSettings(organization.theme) as unknown as Prisma.JsonValue) : null;
  }

  private toStoredThemeSettings(theme: { settings: Prisma.JsonValue; logoObjectKey: string | null; logoMimeType: string | null }) {
    return {
      ...(theme.settings as Partial<ThemeSettingsInput>),
      ...(theme.logoObjectKey ? { logoObjectKey: theme.logoObjectKey } : {}),
      ...(theme.logoMimeType ? { logoMimeType: theme.logoMimeType } : {}),
    };
  }

  private settingsDocument(theme: StoredThemeSettings | null): Prisma.InputJsonValue {
    if (!theme) return {};

    const settings = { ...theme };
    delete settings.logoObjectKey;
    delete settings.logoMimeType;

    return settings as Prisma.InputJsonValue;
  }

  private async withResolvedLogoUrl(themeSettings: Prisma.JsonValue | null): Promise<Prisma.JsonValue | null> {
    const settings = themeSettings as StoredThemeSettings | null;
    if (!settings) return themeSettings;

    const withLogo: Record<string, unknown> = { ...settings };
    if (settings.logoObjectKey) {
      withLogo['logoUrl'] = await this.uploadService.getInlinePresignedUrl(settings.logoObjectKey, settings.logoMimeType ?? 'image/png');
    }
    // The administrator's page gets the addresses and the dimming; object keys never leave the server.
    if (settings.startBackgrounds) {
      withLogo['startBackgrounds'] = await this.resolveStartBackgrounds(settings.startBackgrounds, false);
    }

    return (settings.logoObjectKey || settings.startBackgrounds ? withLogo : themeSettings) as unknown as Prisma.JsonValue;
  }
}
