import type { PrismaService } from '../../database/prisma.service.js';
import { loadPasswordPolicy } from './password-policy.js';

/** Stage 28.10: how many days the password of the signed-in person still lasts; null when the organization sets no term. */
export async function passwordDaysLeft(prisma: PrismaService, claims: { sub: string; organizationId: string }) {
  const user = await prisma.user.findFirst({
    where: { id: claims.sub, organizationId: claims.organizationId, status: 'active', deletedAt: null },
    select: { organizationId: true, passwordChangedAt: true, createdAt: true },
  });
  const { maxAgeDays } = await loadPasswordPolicy(prisma, claims.organizationId);
  if (!user || !maxAgeDays) return { daysLeft: null };
  const until = (user.passwordChangedAt ?? user.createdAt).getTime() + maxAgeDays * 24 * 60 * 60 * 1000;
  return { daysLeft: Math.max(0, Math.ceil((until - Date.now()) / (24 * 60 * 60 * 1000))) };
}
