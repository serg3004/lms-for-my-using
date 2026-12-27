import { createHash } from 'node:crypto';

import type { Prisma } from '@prisma/client';

export type AdminNotice = {
  type: string;
  data: Prisma.InputJsonObject;
  link: string;
  /** A notice about the same thing is written only once: the id is made from this key and the administrator. */
  once?: string;
  createdAt?: Date;
};

function onceId(key: string): string {
  const hex = createHash('sha256').update(key).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Writes a notice in «Уведомления» of every active administrator of the organization; returns how many were written. */
export async function notifyAdmins(db: Prisma.TransactionClient, organizationId: string, notice: AdminNotice): Promise<number> {
  const admins = await db.membership.findMany({
    where: { organizationId, role: 'admin', user: { status: 'active', deletedAt: null } },
    select: { userId: true },
    distinct: ['userId'],
  });
  if (admins.length === 0) return 0;
  const written = await db.notification.createMany({
    data: admins.map(({ userId }) => ({
      ...(notice.once ? { id: onceId(`${notice.once}:${userId}`) } : {}),
      ...(notice.createdAt ? { createdAt: notice.createdAt } : {}),
      organizationId, userId, type: notice.type, data: notice.data, link: notice.link,
    })),
    skipDuplicates: true,
  });
  return written.count;
}
