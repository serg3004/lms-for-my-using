import { createHash, randomBytes } from 'node:crypto';

import { letter, type CustomTexts } from '../../common/custom-texts.js';
import { notifyAdmins } from '../../common/notify-admins.js';
import type { PrismaService } from '../../database/prisma.service.js';

export const invitationLifetimeDays = 7;
export const invitationLifetimeMs = invitationLifetimeDays * 24 * 60 * 60 * 1000;

export function createInvitationToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashInvitationToken(token) };
}

export function hashInvitationToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export type InvitationLocale = 'ru' | 'en' | 'kk' | 'zh';
export type InvitationMailParams = { firstName: string; organizationName: string; link: string; days: number };

export function resolveInvitationLocale(locale: string | null | undefined): InvitationLocale {
  const code = (locale ?? '').toLowerCase().slice(0, 2);
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
}

/** The language of the person who is invited (`User.locale`), never the language of the administrator. */
export function buildInvitationMail(locale: string | null | undefined, params: InvitationMailParams, own?: CustomTexts) {
  return letter('mail_invitation', locale, params, own);
}

type Joined = { id: string; organizationId: string; firstName: string; lastName: string; email: string };

type JoinedHook = (prisma: PrismaService, organizationId: string, userIds: string[]) => Promise<void>;
/** Set by the auto-assignment module when the application starts: it imports auth, so auth cannot import it. */
let joinedHook: JoinedHook | undefined;
export function onPersonJoined(hook: JoinedHook): void {
  joinedHook = hook;
}

/** Stage 28.7: the administrators see in «Уведомления» that an invited person joined. It never fails the activation; `result` is handed back. */
export async function announceJoined<T>(prisma: PrismaService, logger: { warn(message: string): void }, user: Joined, result: T): Promise<T> {
  await notifyAdmins(prisma, user.organizationId, {
    type: 'invitation_accepted', once: `invitation_accepted:${user.id}`, link: '/admin/users',
    data: { userId: user.id, name: `${user.lastName} ${user.firstName}`.trim() || user.email },
  }).catch(() => {
    logger.warn('Failed to tell the administrators about the accepted invitation');
  });
  // Stage 28.9: an invited person counts from now: groups, position courses and auto-assignment rules run.
  await joinedHook?.(prisma, user.organizationId, [user.id]);
  return result;
}
