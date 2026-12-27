import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import { loadEffectiveSettings } from './checklist-settings-overrides.js';
import type { SubmitChecklistLocationCaptureInput } from './checklists.schemas.js';

/**
 * Stage 28.7: the required place and site photo (stage 27.18) for a check the employee fills in alone, started by
 * themselves, by a workplace QR or assigned to them. A check of a session is covered by the session itself.
 */

async function policyOf(prisma: PrismaService, organizationId: string, checklistId: string) {
  const [effective, settings] = await Promise.all([
    loadEffectiveSettings(prisma, organizationId, checklistId),
    prisma.checklistWorkplaceSettings.findUnique({ where: { organizationId }, select: { requireSitePhoto: true } }),
  ]);
  return { policy: effective.defaultGeolocationPolicy, requirePhoto: settings?.requireSitePhoto === true };
}

export async function sitePhotoRule(prisma: PrismaService, organizationId: string) {
  const settings = await prisma.checklistWorkplaceSettings.findUnique({ where: { organizationId }, select: { requireSitePhoto: true } });
  return { policy: 'off' as const, requirePhoto: settings?.requireSitePhoto === true, place: null };
}

/** The code of a workplace opens its check-list, also one that is otherwise given out by assignment. */
export async function startableBy(prisma: PrismaService, organizationId: string, checklistId: string, workplaceToken?: string) {
  const byCode = workplaceToken
    ? await prisma.workplace.findFirst({ where: { organizationId, token: workplaceToken, kind: 'checklist', targetId: checklistId, mapOnly: false }, select: { id: true } })
    : null;
  return byCode ? {} : { accessMode: 'free' as const };
}

/** The open self-filled check of this person; anything else is not found. */
async function ownCheck(prisma: PrismaService, organizationId: string, instanceId: string, userId: string) {
  const instance = await prisma.checklistInstance.findFirst({
    where: { id: instanceId, organizationId, userId, deletedAt: null },
    select: { id: true, checklistId: true, status: true, session: { select: { id: true } }, place: { select: { status: true } } },
  });
  if (!instance || instance.session) throw new NotFoundException('Checklist instance not found');
  return instance;
}

export async function selfCheckPlaceRules(prisma: PrismaService, organizationId: string, instanceId: string, userId: string) {
  const instance = await ownCheck(prisma, organizationId, instanceId, userId);
  return { ...(await policyOf(prisma, organizationId, instance.checklistId)), place: instance.place?.status ?? null };
}

/** A recorded place is kept; a refused or failed attempt may be tried again. */
export async function saveSelfCheckPlace(prisma: PrismaService, organizationId: string, instanceId: string, userId: string, input: SubmitChecklistLocationCaptureInput) {
  const instance = await ownCheck(prisma, organizationId, instanceId, userId);
  if (instance.status !== 'assigned' && instance.status !== 'in_progress') throw new ConflictException('The check is already finished');
  const { policy } = await policyOf(prisma, organizationId, instance.checklistId);
  if (policy === 'off') throw new ConflictException('Geolocation capture is disabled for this checklist');
  if (instance.place?.status === 'captured') return { place: 'captured' as const };
  const captured = input.status === 'captured';
  const data = {
    status: input.status, capturedBy: userId, capturedAt: new Date(),
    latitude: captured ? (input.latitude ?? null) : null, longitude: captured ? (input.longitude ?? null) : null, accuracyMeters: captured ? (input.accuracyMeters ?? null) : null,
  };
  await prisma.checklistInstanceLocation.upsert({ where: { instanceId }, create: { organizationId, instanceId, ...data }, update: data });
  return { place: input.status };
}

/** Refuses to finish a self-filled check without what the organization asks for. */
export async function assertSelfCheckPlaceAndPhoto(prisma: PrismaService, organizationId: string, instanceId: string, checklistId: string) {
  const { policy, requirePhoto } = await policyOf(prisma, organizationId, checklistId);
  if (policy === 'required') {
    const captured = await prisma.checklistInstanceLocation.count({ where: { instanceId, organizationId, status: 'captured' } });
    if (captured === 0) throw new UnprocessableEntityException('The place of the check is required: allow the location and try again, or ask an administrator to record it');
  }
  if (requirePhoto) {
    const photos = await prisma.checklistItemResult.count({ where: { instanceId, organizationId, photoObjectKey: { not: null } } });
    if (photos === 0) throw new UnprocessableEntityException('A photo made on the spot is required: attach at least one photo to the check');
  }
}
