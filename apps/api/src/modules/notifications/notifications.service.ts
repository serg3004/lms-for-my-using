import { Injectable, NotFoundException } from '@nestjs/common';

import { loadCustomTexts } from '../../common/custom-texts.js';
import { PrismaService } from '../../database/prisma.service.js';
import { hiddenInApp, noticeMatrices } from './notice-channels.js';

const notificationSelect = {
  id: true,
  type: true,
  data: true,
  link: true,
  readAt: true,
  createdAt: true,
} as const;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listNotifications(userId: string, organizationId: string, limit = 20, cursor?: string) {
    const rows = await this.prisma.notification.findMany({
      where: { userId, organizationId, ...(await this.shownInApp(userId, organizationId)) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: notificationSelect,
    });
    // Stage 28.10: the organization's own wording travels with the notice; the screen picks its language.
    const own = await loadCustomTexts(this.prisma, organizationId);
    return rows.map((row) => (own[row.type] ? { ...row, custom: own[row.type] } : row));
  }

  async countUnread(userId: string, organizationId: string) {
    return this.prisma.notification.count({ where: { userId, organizationId, readAt: null, ...(await this.shownInApp(userId, organizationId)) } });
  }

  /** «В приложении» switched off for a column of «Каналы»: those notices are neither listed nor counted. */
  private async shownInApp(userId: string, organizationId: string) {
    const matrix = (await noticeMatrices(this.prisma, organizationId, [userId])).get(userId);
    const hidden = matrix ? hiddenInApp(matrix) : [];
    return hidden.length > 0 ? { type: { notIn: hidden } } : {};
  }

  async markAsRead(notificationId: string, userId: string, organizationId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId, organizationId },
      select: { id: true },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: new Date() },
      select: notificationSelect,
    });
  }

  async markAllAsRead(userId: string, organizationId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, organizationId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
