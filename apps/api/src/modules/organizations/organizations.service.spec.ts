import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';

import { PrismaService } from '../../database/prisma.service.js';
import { UploadService } from '../upload/upload.service.js';
import { createOrganizationSchema, registerOrganizationSchema, themeSettingsSchema, voicePolicySchema } from './organizations.schemas.js';
import { OrganizationsService } from './organizations.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const uploadService = {} as UploadService;

function createRegistrationInput() {
  return registerOrganizationSchema.parse({
    organization: {
      name: 'Acme LMS',
      slug: 'acme-lms',
    },
    admin: {
      email: 'ADMIN@Example.com',
      password: 'secret-password1',
      firstName: 'Ada',
      lastName: 'Lovelace',
    },
  });
}

describe('Organizations validation', () => {
  it('accepts valid organization input', () => {
    const input = createOrganizationSchema.parse({
      name: 'Acme',
      slug: 'acme',
    });

    expect(input).toEqual({
      name: 'Acme',
      slug: 'acme',
      status: 'active',
      plan: 'trial',
    });
  });

  it('rejects invalid organization slug', () => {
    expect(() =>
      createOrganizationSchema.parse({
        name: 'Acme',
        slug: 'Bad Slug',
      }),
    ).toThrow();
  });

  it('accepts registration input and normalizes admin email', () => {
    const input = createRegistrationInput();

    expect(input.admin.email).toBe('admin@example.com');
    expect(input.organization.status).toBe('active');
    expect(input.organization.plan).toBe('trial');
  });
});

describe('OrganizationsService registration', () => {
  it('creates organization, first admin, and admin membership', async () => {
    const createdMemberships: unknown[] = [];
    const createdUsers: Array<{ accountIdentityId?: string }> = [];
    const prisma = {
      account: { create: async () => ({ id: 'account-1' }) },
      accountIdentity: { create: async ({ data }: { data: { accountId: string; isOwner: boolean } }) => (data.accountId === 'account-1' && data.isOwner ? { id: 'identity-1' } : { id: 'wrong' }) },
      organization: {
        findFirst: async () => null,
        create: async ({ data }: { data: { name: string; slug: string } }) => ({
          id: organizationId,
          name: data.name,
          slug: data.slug,
          status: 'active',
          plan: 'trial',
        }),
      },
      user: {
        findFirst: async () => null,
        create: async ({ data }: { data: { organizationId: string; email: string; passwordHash: string; accountIdentityId?: string } }) => (createdUsers.push(data), {
          id: 'user-1',
          organizationId: data.organizationId,
          email: data.email,
          passwordHash: data.passwordHash,
          firstName: 'Ada',
          lastName: 'Lovelace',
        }),
      },
      membership: {
        create: async ({ data }: { data: unknown }) => {
          createdMemberships.push(data);

          return { id: 'membership-1' };
        },
      },
      $transaction: async (callback: (transaction: unknown) => Promise<unknown>) => callback(prisma),
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, uploadService);
    process.env['PUBLIC_ORGANIZATION_REGISTRATION'] = 'open';

    await expect(service.registerOrganization(createRegistrationInput())).resolves.toMatchObject({
      organization: {
        id: organizationId,
        slug: 'acme-lms',
      },
      admin: {
        id: 'user-1',
        organizationId,
        email: 'admin@example.com',
      },
    });
    expect(createdMemberships).toEqual([
      {
        organizationId,
        userId: 'user-1',
        role: 'admin',
      },
    ]);
    // Stage 27.21: the first administrator is the owner of the new organization's own account.
    expect(createdUsers[0]?.accountIdentityId).toBe('identity-1');
  });

  it('rejects registration when organization slug already exists', async () => {
    const prisma = {
      organization: {
        findFirst: async () => ({ id: organizationId }),
      },
      user: {
        findFirst: async () => null,
      },
      membership: {
        create: async () => ({ id: 'membership-1' }),
      },
      $transaction: async () => {
        throw new Error('should not create');
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, uploadService);
    process.env['PUBLIC_ORGANIZATION_REGISTRATION'] = 'open';

    await expect(service.registerOrganization(createRegistrationInput())).rejects.toBeInstanceOf(ConflictException);
  });

  it('keeps registration without a sign-in closed unless the installation opens it', async () => {
    delete process.env['PUBLIC_ORGANIZATION_REGISTRATION'];
    const service = new OrganizationsService({} as PrismaService, uploadService);

    await expect(service.registerOrganization(createRegistrationInput())).rejects.toBeInstanceOf(ForbiddenException);
  });
});

function createThemeSettingsInput() {
  return themeSettingsSchema.parse({
    colorPrimary: '#4f46e5',
    colorPrimaryHover: '#4338ca',
    colorBackground: '#f5f7fb',
    colorSurface: '#ffffff',
    colorSurfaceMuted: '#f8fafc',
    colorBorder: '#e3e8ef',
    colorText: '#172033',
    colorTextMuted: '#667085',
    shadowCard: '0 8px 24px rgb(23 32 51 / 5%)',
    radiusSm: '6px',
    radiusMd: '11px',
    radiusLg: '18px',
    spacePage: 'clamp(16px, 4vw, 48px)',
    adminSidebarBackground: '#111827',
    adminSidebarText: '#ffffff',
    adminSidebarTextMuted: '#cbd5e1',
    platformName: 'LearnSpace',
  });
}

describe('OrganizationsService theme settings', () => {
  it('returns null theme settings when none have been saved', async () => {
    const prisma = {
      organization: {
        findFirst: async () => ({ theme: null }),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, uploadService);

    await expect(service.getThemeSettings(organizationId)).resolves.toEqual({ themeSettings: null });
  });

  it('throws when the organization does not exist', async () => {
    const prisma = {
      organization: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, uploadService);

    await expect(service.getThemeSettings(organizationId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates and returns the saved theme settings', async () => {
    const themeSettings = createThemeSettingsInput();
    const updateCalls: unknown[] = [];
    const prisma = {
      organization: {
        findFirst: async () => ({ theme: null }),
      },
      organizationTheme: {
        upsert: async (args: { create: { settings: unknown } }) => {
          updateCalls.push(args);
          return { settings: args.create.settings, logoObjectKey: null, logoMimeType: null };
        },
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, uploadService);

    await expect(service.updateThemeSettings(organizationId, themeSettings)).resolves.toEqual({ themeSettings });
    expect(updateCalls).toEqual([
      {
        where: { organizationId },
        create: { organizationId, settings: themeSettings, logoObjectKey: undefined, logoMimeType: undefined },
        update: { settings: themeSettings },
      },
    ]);
  });

  it('resets theme settings back to null', async () => {
    const updateCalls: unknown[] = [];
    const prisma = {
      organization: {
        findFirst: async () => ({
          theme: { settings: createThemeSettingsInput(), logoObjectKey: null, logoMimeType: null },
        }),
      },
      organizationTheme: {
        deleteMany: async (args: unknown) => updateCalls.push(args),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, uploadService);

    await expect(service.resetThemeSettings(organizationId)).resolves.toEqual({ themeSettings: null });
    expect(updateCalls).toEqual([{ where: { organizationId } }]);
  });

  it('preserves the existing logo when saving other theme settings', async () => {
    const themeSettings = createThemeSettingsInput();
    const updateCalls: unknown[] = [];
    const prisma = {
      organization: {
        findFirst: async () => ({
          theme: {
            settings: themeSettings,
            logoObjectKey: 'organizations/org/branding/1',
            logoMimeType: 'image/png',
          },
        }),
      },
      organizationTheme: {
        upsert: async (args: { create: { settings: unknown; logoObjectKey?: string; logoMimeType?: string } }) => {
          updateCalls.push(args);
          return {
            settings: args.create.settings,
            logoObjectKey: args.create.logoObjectKey ?? null,
            logoMimeType: args.create.logoMimeType ?? null,
          };
        },
      },
    } as unknown as PrismaService;
    const getInlinePresignedUrl = jest.fn().mockResolvedValue('https://files.example.com/signed-logo');
    const service = new OrganizationsService(prisma, { getInlinePresignedUrl } as unknown as UploadService);

    const result = await service.updateThemeSettings(organizationId, themeSettings);

    expect(updateCalls).toEqual([
      {
        where: { organizationId },
        create: {
          organizationId,
          settings: themeSettings,
          logoObjectKey: 'organizations/org/branding/1',
          logoMimeType: 'image/png',
        },
        update: { settings: themeSettings },
      },
    ]);
    expect(getInlinePresignedUrl).toHaveBeenCalledWith('organizations/org/branding/1', 'image/png');
    expect(result.themeSettings).toMatchObject({ logoUrl: 'https://files.example.com/signed-logo' });
  });

  it('uploads a logo, stores its object key, and deletes the previous one', async () => {
    const themeSettings = { ...createThemeSettingsInput(), logoObjectKey: 'organizations/org/branding/old', logoMimeType: 'image/jpeg' };
    const updateCalls: unknown[] = [];
    const prisma = {
      organization: {
        findFirst: async () => ({
          theme: {
            settings: createThemeSettingsInput(),
            logoObjectKey: themeSettings.logoObjectKey,
            logoMimeType: themeSettings.logoMimeType,
          },
        }),
      },
      organizationTheme: {
        upsert: async (args: { create: { settings: unknown; logoObjectKey: string; logoMimeType: string } }) => {
          updateCalls.push(args);
          return {
            settings: args.create.settings,
            logoObjectKey: args.create.logoObjectKey,
            logoMimeType: args.create.logoMimeType,
          };
        },
      },
    } as unknown as PrismaService;
    const uploadOrganizationLogo = jest.fn().mockResolvedValue('organizations/org/branding/new');
    const deleteObject = jest.fn().mockResolvedValue(undefined);
    const getInlinePresignedUrl = jest.fn().mockResolvedValue('https://files.example.com/new-logo');
    const service = new OrganizationsService(
      prisma,
      { uploadOrganizationLogo, deleteObject, getInlinePresignedUrl } as unknown as UploadService,
    );
    const file = { mimetype: 'image/png' } as Express.Multer.File;

    const result = await service.uploadLogo(organizationId, file);

    expect(uploadOrganizationLogo).toHaveBeenCalledWith(file, organizationId);
    expect(updateCalls).toEqual([
      {
        where: { organizationId },
        create: {
          organizationId,
          settings: createThemeSettingsInput(),
          logoObjectKey: 'organizations/org/branding/new',
          logoMimeType: 'image/png',
        },
        update: { logoObjectKey: 'organizations/org/branding/new', logoMimeType: 'image/png' },
      },
    ]);
    expect(deleteObject).toHaveBeenCalledWith('organizations/org/branding/old');
    expect(result.themeSettings).toMatchObject({ logoUrl: 'https://files.example.com/new-logo' });
  });
});

describe('OrganizationsService start-page backgrounds', () => {
  type Row = { settings: Record<string, unknown>; logoObjectKey: string | null; logoMimeType: string | null };
  function setup(initial: Row | null) {
    let row = initial;
    const prisma = {
      organization: {
        findFirst: async () => ({ theme: row }),
      },
      organizationTheme: {
        upsert: async (args: { create: Row & { organizationId: string }; update: Partial<Row> }) => {
          row = row ? { ...row, ...args.update } as Row : { settings: args.create.settings, logoObjectKey: null, logoMimeType: null };
          return row;
        },
      },
    } as unknown as PrismaService;
    const uploadOrganizationBackground = jest.fn().mockResolvedValue('organizations/org/start-backgrounds/new');
    const deleteObject = jest.fn().mockResolvedValue(undefined);
    const getInlinePresignedUrl = jest.fn(async (key: unknown) => `https://files.example.com/${String(key).split('/').pop()}`);
    const service = new OrganizationsService(prisma, { uploadOrganizationBackground, deleteObject, getInlinePresignedUrl } as unknown as UploadService);
    return { service, uploadOrganizationBackground, deleteObject, current: () => row };
  }
  const file = { mimetype: 'image/jpeg' } as Express.Multer.File;

  it('stores a picture for one page, replaces the old object and keeps the colors', async () => {
    const { service, deleteObject, current } = setup({
      settings: { ...createThemeSettingsInput(), startBackgrounds: { login: { objectKey: 'organizations/org/start-backgrounds/old', mimeType: 'image/png' } } },
      logoObjectKey: null,
      logoMimeType: null,
    });

    const result = await service.uploadStartBackground(organizationId, 'login', file);

    const stored = current()!.settings as { startBackgrounds: { login: { objectKey: string } }; colorPrimary: string };
    expect(stored.startBackgrounds.login.objectKey).toBe('organizations/org/start-backgrounds/new');
    expect(stored.colorPrimary).toBe(createThemeSettingsInput().colorPrimary);
    expect(deleteObject).toHaveBeenCalledWith('organizations/org/start-backgrounds/old');
    expect(JSON.stringify(result)).not.toContain('objectKey');
    expect(result.themeSettings).toMatchObject({ startBackgrounds: { login: 'https://files.example.com/new' } });
  });

  it('saving the colors does not drop the pictures', async () => {
    const { service, current } = setup({
      settings: { ...createThemeSettingsInput(), startBackgrounds: { all: { objectKey: 'organizations/org/start-backgrounds/a', mimeType: 'image/png' }, dim: 30 } },
      logoObjectKey: null,
      logoMimeType: null,
    });

    await service.updateThemeSettings(organizationId, { ...createThemeSettingsInput(), colorPrimary: '#123456' });

    expect(current()!.settings).toMatchObject({ colorPrimary: '#123456', startBackgrounds: { all: { objectKey: 'organizations/org/start-backgrounds/a' }, dim: 30 } });
  });

  it('removes a picture and deletes its object', async () => {
    const { service, deleteObject, current } = setup({
      settings: { ...createThemeSettingsInput(), startBackgrounds: { badge: { objectKey: 'organizations/org/start-backgrounds/b', mimeType: 'image/png' } } },
      logoObjectKey: null,
      logoMimeType: null,
    });

    await service.removeStartBackground(organizationId, 'badge');

    expect(deleteObject).toHaveBeenCalledWith('organizations/org/start-backgrounds/b');
    expect(JSON.stringify(current()!.settings)).not.toContain('start-backgrounds/b');
  });

  it('the public read gives only addresses: a page without its own picture falls back to the shared one', async () => {
    const { service } = setup({
      settings: { ...createThemeSettingsInput(), startBackgrounds: { all: { objectKey: 'organizations/org/start-backgrounds/all', mimeType: 'image/png' }, badge: { objectKey: 'organizations/org/start-backgrounds/own', mimeType: 'image/png' }, dim: 20 } },
      logoObjectKey: 'organizations/org/branding/logo',
      logoMimeType: 'image/png',
    });

    const result = await service.getPublicStartPages('Acme');

    expect(result).toEqual({
      login: 'https://files.example.com/all',
      activate: 'https://files.example.com/all',
      badge: 'https://files.example.com/own',
      all: 'https://files.example.com/all',
      dim: 20,
    });
  });

  it('an unknown organization or one without pictures gives empty addresses and the default dimming', async () => {
    const { service } = setup(null);
    expect(await service.getPublicStartPages(organizationId)).toEqual({ login: null, activate: null, badge: null, all: null, dim: 45 });
  });
});

describe('Organization voice policy (PR 511)', () => {
  function voiceSetup(updated = 1) {
    const row = { dictationEnabled: true, voiceNotesEnabled: false, voiceNoteMaxSeconds: 120, voiceNotesPerComment: 3, voiceSettingsVersion: 4 };
    const prisma = { organization: { findFirst: jest.fn(async () => ({ id: organizationId, ...row })), updateMany: jest.fn(async () => ({ count: updated })) } };
    const auditLog = { record: jest.fn(async () => undefined) };
    const service = new OrganizationsService(prisma as unknown as PrismaService, uploadService, auditLog as never);
    return { service, prisma, auditLog };
  }
  const change = { dictationEnabled: true, voiceNotesEnabled: true, maxSeconds: 60, perComment: 2, version: 4 };

  it('defaults to dictation on and voice off', async () => {
    const { service } = voiceSetup();
    await expect(service.getVoicePolicy(organizationId)).resolves.toEqual({ dictationEnabled: true, voiceNotesEnabled: false, maxSeconds: 120, perComment: 3, version: 4 });
  });

  it('saves against the seen version, raises it and audits the change with before and after', async () => {
    const { service, prisma, auditLog } = voiceSetup();
    await expect(service.updateVoicePolicy(organizationId, change, 'admin-1')).resolves.toMatchObject({ voiceNotesEnabled: true, maxSeconds: 60, version: 5 });
    expect(prisma.organization.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: organizationId, voiceSettingsVersion: 4 } }));
    expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'organization.voice_policy_updated', actorId: 'admin-1', metadata: expect.objectContaining({ before: expect.objectContaining({ voiceNotesEnabled: false }), after: expect.objectContaining({ voiceNotesEnabled: true }) }) }));
  });

  it('answers 409 when the settings were changed by someone else, without an audit entry', async () => {
    const { service, auditLog } = voiceSetup(0);
    await expect(service.updateVoicePolicy(organizationId, change, 'admin-1')).rejects.toBeInstanceOf(ConflictException);
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it('does not audit a save that changes nothing', async () => {
    const { service, auditLog } = voiceSetup();
    await service.updateVoicePolicy(organizationId, { dictationEnabled: true, voiceNotesEnabled: false, maxSeconds: 120, perComment: 3, version: 4 });
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it('validates the limits', () => {
    expect(() => voicePolicySchema.parse({ ...change, maxSeconds: 121 })).toThrow();
    expect(() => voicePolicySchema.parse({ ...change, perComment: 4 })).toThrow();
    expect(() => voicePolicySchema.parse({ ...change, extra: true })).toThrow();
  });
});

describe('adding an organization (plan 28.17)', () => {
  const input = createOrganizationSchema.parse({ name: 'Branch', slug: 'branch', plan: 'enterprise' });
  const actor = { id: 'user-1', organizationId: 'space-1' } as never;
  const service = (origin: unknown) => {
    const create = jest.fn(({ data }: { data: unknown }) => Promise.resolve(data));
    const prisma = { organization: { findFirst: jest.fn().mockResolvedValueOnce(origin).mockResolvedValue(null), findUnique: jest.fn().mockResolvedValue(null), create } };
    return { create, run: () => new OrganizationsService(prisma as never, {} as never, {} as never).createOrganization(input, actor) };
  };

  it('refuses an administrator who does not own the account', async () => {
    const { create, run } = service(null);

    await expect(run()).rejects.toThrow('Only the account owner can add organizations');
    expect(create).not.toHaveBeenCalled();
  });

  it('puts the organization of the owner into the account, with the plan of the account', async () => {
    const { run } = service({ accountId: 'account-1', plan: 'standard' });

    await expect(run()).resolves.toMatchObject({ accountId: 'account-1', plan: 'standard', slug: 'branch' });
  });
});
