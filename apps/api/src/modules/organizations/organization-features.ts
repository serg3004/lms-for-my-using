import { NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogService } from '../audit-log/public.js';
import type { OrganizationFeaturesInput } from './organizations.schemas.js';

/** Which optional modules the organization has switched on; every switch that moves is written to the journal. */
export class OrganizationFeatureSwitches {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async getFeatures(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId },
      select: { longreadEnabled: true, customRolesEnabled: true, telegramDeliveryEnabled: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');

    return { longreadEnabled: organization.longreadEnabled, customRolesEnabled: organization.customRolesEnabled, telegramDeliveryEnabled: organization.telegramDeliveryEnabled };
  }

  async updateFeatures(organizationId: string, input: OrganizationFeaturesInput, actorId: string | null = null) {
    const existing = await this.getFeatures(organizationId);
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        longreadEnabled: input.longreadEnabled,
        ...(input.customRolesEnabled === undefined ? {} : { customRolesEnabled: input.customRolesEnabled }),
        ...(input.telegramDeliveryEnabled === undefined ? {} : { telegramDeliveryEnabled: input.telegramDeliveryEnabled }),
      },
      select: { longreadEnabled: true, customRolesEnabled: true, telegramDeliveryEnabled: true },
    });

    if (existing.longreadEnabled !== updated.longreadEnabled) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.features_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Longread lessons ${updated.longreadEnabled ? 'enabled' : 'disabled'}`,
        metadata: { longreadEnabled: updated.longreadEnabled },
      });
    }
    if (existing.customRolesEnabled !== updated.customRolesEnabled) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.features_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Custom roles ${updated.customRolesEnabled ? 'enabled' : 'disabled'}`,
        metadata: { customRolesEnabled: updated.customRolesEnabled },
      });
    }

    if (existing.telegramDeliveryEnabled !== updated.telegramDeliveryEnabled) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'organization.features_updated',
        targetType: 'organization',
        targetId: organizationId,
        summary: `Telegram delivery ${updated.telegramDeliveryEnabled ? 'enabled' : 'disabled'}`,
        metadata: { telegramDeliveryEnabled: updated.telegramDeliveryEnabled },
      });
    }

    return { longreadEnabled: updated.longreadEnabled, customRolesEnabled: updated.customRolesEnabled, telegramDeliveryEnabled: updated.telegramDeliveryEnabled };
  }
}
