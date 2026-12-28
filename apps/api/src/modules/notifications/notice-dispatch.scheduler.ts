import { Injectable, Logger } from '@nestjs/common';

import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { isTelegramConfigured, telegramGateway } from '../../common/telegram/telegram.js';
import { WorkerLoop } from '../../common/worker-loop.js';
import { PrismaService } from '../../database/prisma.service.js';
import { resolveMessageLocale } from './escalation-texts.js';
import { loadCustomTexts, textLang, type CustomTexts } from '../../common/custom-texts.js';
import { NOTICE_COLUMNS, allowsNotice, noticeMatrices } from './notice-channels.js';
import { NOTICE_TEXTS } from './notice-texts.js';

const CHECK_INTERVAL_MS = 60 * 1_000;
const BATCH = 100;
/** A notice older than this is no longer worth a message: it stays in the app. */
const FRESH_MS = 24 * 60 * 60 * 1_000;

/** These types already get their e-mail where they are created; the dispatcher must not send a second one. */
const MAILED_AT_SOURCE = new Set([
  'assignment_new',
  'certificate_expiring',
  'checklist_instance_transferred',
  'checklist_session_completed',
  'checklist_session_incomplete_after_start_reminder',
  'checklist_session_pre_start_reminder',
  'checklist_session_rescheduled',
  'checklist_session_scheduled',
]);

function noticeText(locale: string | null, type: string, data: unknown, own: CustomTexts): { title: string; message: string } | null {
  const texts: Record<string, { title: string; message: string }> = NOTICE_TEXTS[resolveMessageLocale(locale)];
  const standard = texts[type];
  if (!standard) return null;
  const changed = own[type]?.[textLang(locale)];
  const text = { title: changed?.title || standard.title, message: changed?.body || standard.message };
  const values = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const fill = (template: string) => template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = values[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '—';
  });
  // A work to review also names who sent it, as the app does.
  const author = type === 'work_submitted' && typeof values['learnerName'] === 'string' && values['learnerName'] ? `${values['learnerName']} · ` : '';
  return { title: fill(text.title), message: `${author}${fill(text.message)}` };
}

/**
 * Stage 28.7: the switches of «Каналы» apply to every notice. The worker process (`BACKGROUND_JOBS_RUN_WORKER=true`)
 * takes the new notices once a minute and sends them by e-mail and Telegram to those who have the channel switched on.
 */
@Injectable()
export class NoticeDispatchScheduler extends WorkerLoop {
  private readonly logger = new Logger(NoticeDispatchScheduler.name);

  constructor(private readonly prisma: PrismaService) {
    super(CHECK_INTERVAL_MS);
  }

  async run(now = new Date()): Promise<number> {
    let sent = 0;
    try {
      const pending = await this.prisma.notification.findMany({
        where: { dispatchedAt: null, createdAt: { gte: new Date(now.getTime() - FRESH_MS) }, type: { in: Object.keys(NOTICE_COLUMNS) } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: BATCH,
        select: { id: true, organizationId: true, userId: true, type: true, data: true, link: true, user: { select: { email: true, locale: true, status: true, deletedAt: true } } },
      });
      for (const notice of pending) {
        // Claimed first: a second worker or a repeat run never sends the same notice twice.
        const claimed = await this.prisma.notification.updateMany({ where: { id: notice.id, dispatchedAt: null }, data: { dispatchedAt: now } });
        if (claimed.count !== 1 || notice.user.status !== 'active' || notice.user.deletedAt) continue;
        sent += await this.deliver(notice);
      }
    } catch (error) {
      this.logger.warn('Notices were not sent', error);
    }
    return sent;
  }

  private async deliver(notice: { organizationId: string; userId: string; type: string; data: unknown; link: string | null; user: { email: string; locale: string | null } }): Promise<number> {
    const text = noticeText(notice.user.locale, notice.type, notice.data, await loadCustomTexts(this.prisma, notice.organizationId));
    if (!text) return 0;
    const matrix = (await noticeMatrices(this.prisma, notice.organizationId, [notice.userId])).get(notice.userId);
    if (!matrix) return 0;
    const base = (process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '');
    const body = notice.link ? `${text.message}\n${base}${notice.link}` : text.message;
    let sent = 0;
    if (!MAILED_AT_SOURCE.has(notice.type) && isMailConfigured() && allowsNotice(matrix, 'mail', notice.type)) {
      try {
        await sendMail({ to: notice.user.email, subject: text.title, text: body });
        sent += 1;
      } catch {
        this.logger.warn(`Notice e-mail was not delivered (${notice.type})`);
      }
    }
    if (isTelegramConfigured() && allowsNotice(matrix, 'tg', notice.type)) {
      try {
        const link = await this.prisma.userTelegramLink.findUnique({ where: { userId: notice.userId }, select: { chatId: true } });
        if (link) {
          await telegramGateway.send(link.chatId, body);
          sent += 1;
        }
      } catch {
        this.logger.warn(`Notice Telegram message was not delivered (${notice.type})`);
      }
    }
    return sent;
  }
}
