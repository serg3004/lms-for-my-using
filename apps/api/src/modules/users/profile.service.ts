import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { rolePolicies } from '../auth/public.js';
import { departmentDefaults } from '../departments/public.js';
import { ManagerTeamScope } from '../manager-team-scope/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { fieldAuditMetadata, UserFieldsService } from '../user-fields/public.js';
import type { FieldChange } from '../user-fields/public.js';
import { UploadService, validateUploadFile } from '../upload/public.js';
import { processProfilePhoto } from './profile-photo.js';
import { PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_MIME_TYPES, type UpdateOwnProfileInput } from './profile.schemas.js';

const profileSelect = { phone: true, locale: true, timezone: true, aboutMe: true, photoMimeType: true, profileVersion: true, createdAt: true } as const;

type ProfileRow = { phone: string | null; locale: string; timezone: string; aboutMe: string | null; photoMimeType: string | null; profileVersion: number; createdAt?: Date };

function toProfile(row: ProfileRow) {
  return { phone: row.phone, locale: row.locale, timezone: row.timezone, aboutMe: row.aboutMe, hasPhoto: row.photoMimeType !== null, version: row.profileVersion, createdAt: row.createdAt?.toISOString() ?? null };
}

/** The fields of the request that differ from what is stored; an empty phone or note is stored as nothing. */
function profileChanges(current: Pick<ProfileRow, 'phone' | 'locale' | 'timezone' | 'aboutMe'>, input: UpdateOwnProfileInput) {
  const data: { phone?: string | null; locale?: string; timezone?: string; aboutMe?: string | null } = {};
  if (input.phone !== undefined && (input.phone || null) !== current.phone) data.phone = input.phone || null;
  if (input.locale !== undefined && input.locale !== current.locale) data.locale = input.locale;
  if (input.timezone !== undefined && input.timezone !== current.timezone) data.timezone = input.timezone;
  if (input.aboutMe !== undefined && (input.aboutMe || null) !== current.aboutMe) data.aboutMe = input.aboutMe || null;
  return data;
}

/** PR 496: a person's own profile: the few fields they may edit, their photo, and who may see the photo. */
@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly upload: UploadService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
    private readonly teamScope: ManagerTeamScope = new ManagerTeamScope(),
    private readonly fields: UserFieldsService = new UserFieldsService(prisma, auditLog),
  ) {}

  async getOwnProfile(userId: string, organizationId: string) {
    const row = await this.prisma.user.findFirst({ where: { id: userId, organizationId, deletedAt: null }, select: profileSelect });
    if (!row) throw new NotFoundException('User not found');
    const values = await this.fields.readValues(organizationId, [userId], 'self');
    return { ...toProfile(row), customFields: values.get(userId) ?? {}, department: await this.ownDepartment(userId, organizationId) };
  }

  /** Stage 28.9: the person's department and where it is. */
  private async ownDepartment(userId: string, organizationId: string): Promise<{ name: string; address: string | null } | null> {
    const placed = await this.prisma.departmentMembership.findFirst({
      where: { organizationId, userId, effectiveTo: null }, orderBy: { isPrimary: 'desc' }, select: { department: { select: { id: true, name: true } } },
    });
    if (!placed) return null;
    const { address } = await departmentDefaults(this.prisma, organizationId, placed.department.id);
    return { name: placed.department.name, address: address ?? null };
  }

  async updateOwnProfile(userId: string, organizationId: string, input: UpdateOwnProfileInput) {
    const current = await this.prisma.user.findFirst({ where: { id: userId, organizationId, deletedAt: null }, select: profileSelect });
    if (!current) throw new NotFoundException('User not found');
    if (current.profileVersion !== input.version) throw new ConflictException('The profile was changed elsewhere. Reload it and try again');

    const data = profileChanges(current, input);
    const changed = Object.keys(data);
    if (changed.length === 0 && !input.customFields) return this.getOwnProfile(userId, organizationId);

    // The version in the WHERE clause makes two simultaneous saves safe: the second one updates nothing and gets a 409.
    let fieldChanges: FieldChange[] = [];
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: userId, organizationId, profileVersion: input.version },
        data: { ...data, profileVersion: { increment: 1 } },
      });
      if (result.count === 0) throw new ConflictException('The profile was changed elsewhere. Reload it and try again');
      // PR 499: custom fields the person may edit themselves; the same rules and the same transaction as the rest.
      if (input.customFields) fieldChanges = await this.fields.applyValues(tx, { organizationId, userId, viewer: 'self', input: input.customFields, mode: 'update' });
    });

    await this.auditLog.record({
      organizationId,
      actorId: userId,
      action: 'user.profile_updated',
      targetType: 'user',
      targetId: userId,
      summary: `User changed own profile fields: ${[...changed, ...fieldChanges.map((change) => change.key)].join(', ')}`,
      // Field names only: phone numbers and notes are personal data and do not belong in the audit trail.
      metadata: { fields: changed, ...fieldAuditMetadata(fieldChanges) },
    });
    return this.getOwnProfile(userId, organizationId);
  }

  async setOwnPhoto(userId: string, organizationId: string, file: Express.Multer.File) {
    if (!PROFILE_PHOTO_MIME_TYPES.has(file.mimetype)) throw new BadRequestException('The photo must be a JPEG, PNG or WebP image');
    if (file.size > PROFILE_PHOTO_MAX_BYTES) throw new BadRequestException('The photo must not be larger than 1 MB');
    validateUploadFile(file);

    const previous = await this.prisma.user.findFirst({ where: { id: userId, organizationId, deletedAt: null }, select: { photoObjectKey: true, photoThumbObjectKey: true } });
    if (!previous) throw new NotFoundException('User not found');

    // Both variants are re-encoded here: what is stored is a trimmed picture and a square thumbnail, never the uploaded bytes.
    const photo = await processProfilePhoto(file.buffer);
    const [fullKey, thumbKey] = await Promise.all([
      this.upload.uploadUserPhoto(photo.full, photo.mimeType, organizationId, userId, 'full'),
      this.upload.uploadUserPhoto(photo.thumb, photo.mimeType, organizationId, userId, 'thumb'),
    ]);
    await this.prisma.user.update({
      where: { id: userId, organizationId },
      data: { photoObjectKey: fullKey, photoThumbObjectKey: thumbKey, photoMimeType: photo.mimeType, profileVersion: { increment: 1 } },
    });
    await this.deleteStored([previous.photoObjectKey, previous.photoThumbObjectKey]);

    await this.auditLog.record({ organizationId, actorId: userId, action: 'user.photo_changed', targetType: 'user', targetId: userId, summary: 'User changed own photo' });
    return this.getOwnProfile(userId, organizationId);
  }

  async removeOwnPhoto(userId: string, organizationId: string) {
    const current = await this.prisma.user.findFirst({ where: { id: userId, organizationId, deletedAt: null }, select: { photoObjectKey: true, photoThumbObjectKey: true } });
    if (!current) throw new NotFoundException('User not found');
    if (!current.photoObjectKey) return this.getOwnProfile(userId, organizationId);

    await this.prisma.user.update({ where: { id: userId, organizationId }, data: { photoObjectKey: null, photoThumbObjectKey: null, photoMimeType: null, profileVersion: { increment: 1 } } });
    await this.deleteStored([current.photoObjectKey, current.photoThumbObjectKey]);
    await this.auditLog.record({ organizationId, actorId: userId, action: 'user.photo_removed', targetType: 'user', targetId: userId, summary: 'User removed own photo' });
    return this.getOwnProfile(userId, organizationId);
  }

  /** The photo is visible to its owner and to those who may read that user (administrator; manager within the team). */
  async getPhotoFile(targetId: string, actor: TeamScopeActor, size: 'full' | 'thumb' = 'full') {
    const own = targetId === actor.id;
    if (!own && !actor.roles.some((role) => (rolePolicies.usersRead as readonly string[]).includes(role))) throw new NotFoundException('Photo not found');

    const user = await this.prisma.user.findFirst({
      where: { id: targetId, organizationId: actor.organizationId, deletedAt: null, ...(own ? {} : this.teamScope.user(actor)) },
      select: { photoObjectKey: true, photoThumbObjectKey: true, photoMimeType: true, profileVersion: true },
    });
    const key = size === 'thumb' ? user?.photoThumbObjectKey ?? user?.photoObjectKey : user?.photoObjectKey;
    if (!user || !key || !user.photoMimeType) throw new NotFoundException('Photo not found');

    const bytes = await this.upload.getObjectBytes(key, PROFILE_PHOTO_MAX_BYTES * 2);
    if (!bytes) throw new NotFoundException('Photo not found');
    return { bytes, mimeType: user.photoMimeType, version: user.profileVersion };
  }

  private async deleteStored(keys: Array<string | null>) {
    await Promise.all(keys.filter((key): key is string => key !== null).map((key) => this.upload.deleteObject(key).catch(() => undefined)));
  }
}
