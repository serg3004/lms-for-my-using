import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { certificateTitle } from '../../common/longread-certificate.js';
import { loadCustomTexts } from '../../common/custom-texts.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import { isTelegramConfigured, telegramGateway } from '../../common/telegram/telegram.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { dateText, escalationLetter } from './escalation-texts.js';
import {
  DEFAULT_MATRIX,
  type EscalationChannel,
  type EscalationEvent,
  type EscalationRecipient,
  type PreferenceMatrix,
  createEscalationRuleSchema,
  updateEscalationRuleSchema,
} from './escalation.schemas.js';
import type { z } from 'zod';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const MAX_RULES = 50;
const MAX_SUBJECTS_PER_RULE = 200;
const LOOK_BACK_MS = 60 * DAY_MS;

/** Who the message is about, where it came from and what the text says. */
type Subject = { key: string; personId: string; data: { name: string; title: string; date: string; score: number | null }; link: string };
type EscalationRunResult = { checked: number; sent: number; skipped: number; failed: number };

const fullName = (user: { firstName: string; lastName: string }) => `${user.lastName} ${user.firstName}`.trim();
/** Column of the preference matrix: 1 = «deadline near», 2 = «result of a check». */
const preferenceColumn = (event: EscalationEvent) => (event === 'viol' ? 2 : 1);

type Delivery = { organizationId: string; ruleId: string; event: EscalationEvent; channel: EscalationChannel; subject: Subject; recipientId: string; now: Date };

@Injectable()
export class EscalationService {
  private readonly logger = new Logger(EscalationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  listRules(organizationId: string) {
    return this.prisma.escalationRule.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, event: true, delay: true, recipient: true, channel: true, enabled: true, createdAt: true },
    });
  }

  async createRule(organizationId: string, actorId: string, input: z.infer<typeof createEscalationRuleSchema>) {
    if ((await this.prisma.escalationRule.count({ where: { organizationId } })) >= MAX_RULES) {
      throw new BadRequestException('Too many escalation rules');
    }
    const created = await this.prisma.escalationRule.create({
      data: { organizationId, createdById: actorId, ...input },
      select: { id: true, event: true, delay: true, recipient: true, channel: true, enabled: true, createdAt: true },
    });
    await this.auditLog.record({ organizationId, actorId, action: 'escalation_rule.created', targetType: 'escalation_rule', targetId: created.id, summary: `Escalation rule created: ${created.event} after ${created.delay} h to ${created.recipient} by ${created.channel}` });
    return created;
  }

  async updateRule(organizationId: string, id: string, input: z.infer<typeof updateEscalationRuleSchema>, actorId: string | null = null) {
    const found = await this.prisma.escalationRule.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException('Escalation rule not found');
    const updated = await this.prisma.escalationRule.update({
      where: { id },
      data: input,
      select: { id: true, event: true, delay: true, recipient: true, channel: true, enabled: true, createdAt: true },
    });
    await this.auditLog.record({ organizationId, actorId, action: 'escalation_rule.updated', targetType: 'escalation_rule', targetId: id, summary: `Escalation rule changed: ${updated.event}`, metadata: { fields: Object.keys(input) } });
    return updated;
  }

  async deleteRule(organizationId: string, id: string, actorId: string | null = null): Promise<void> {
    const found = await this.prisma.escalationRule.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException('Escalation rule not found');
    await this.prisma.escalationRule.delete({ where: { id } });
    await this.auditLog.record({ organizationId, actorId, action: 'escalation_rule.deleted', targetType: 'escalation_rule', targetId: id, summary: 'Escalation rule deleted' });
  }

  async listLog(organizationId: string, limit: number) {
    const items = await this.prisma.escalationLog.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { id: true, event: true, channel: true, recipientId: true, status: true, reason: true, data: true, createdAt: true },
    });
    const ids = [...new Set(items.map((item) => item.recipientId).filter((id): id is string => Boolean(id)))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }) : [];
    const names = new Map(users.map((user) => [user.id, fullName(user)]));
    return items.map(({ recipientId, ...item }) => ({ ...item, recipientName: recipientId ? names.get(recipientId) ?? null : null }));
  }

  /** The choice of channels of one person (the standard one until they change it). */
  async getPreferences(userId: string, organizationId: string): Promise<{ matrix: PreferenceMatrix }> {
    const row = await this.prisma.notificationPreference.findFirst({ where: { userId, organizationId }, select: { matrix: true } });
    return { matrix: (row?.matrix as PreferenceMatrix | undefined) ?? DEFAULT_MATRIX };
  }

  async setPreferences(userId: string, organizationId: string, matrix: PreferenceMatrix): Promise<{ matrix: PreferenceMatrix }> {
    await this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, organizationId, matrix },
      update: { matrix },
    });
    return { matrix };
  }

  /** Every organization with a switched-on rule; used by the worker. */
  async runAll(now = new Date()): Promise<EscalationRunResult> {
    const organizations = await this.prisma.escalationRule.findMany({ where: { enabled: true }, distinct: ['organizationId'], select: { organizationId: true } });
    const total: EscalationRunResult = { checked: 0, sent: 0, skipped: 0, failed: 0 };
    for (const { organizationId } of organizations) {
      try {
        const result = await this.run(organizationId, now);
        total.checked += result.checked; total.sent += result.sent; total.skipped += result.skipped; total.failed += result.failed;
      } catch (error) {
        this.logger.warn(`Escalation run failed for one organization: ${error instanceof Error ? error.message : 'unknown'}`);
      }
    }
    return total;
  }

  /** Looks at everything every switched-on rule watches and tells whoever has not yet been told. Safe to repeat. */
  async run(organizationId: string, now = new Date()): Promise<EscalationRunResult> {
    const rules = await this.prisma.escalationRule.findMany({ where: { organizationId, enabled: true }, orderBy: { createdAt: 'asc' } });
    const result: EscalationRunResult = { checked: 0, sent: 0, skipped: 0, failed: 0 };
    for (const rule of rules) {
      const subjects = await this.subjects(organizationId, rule.event as EscalationEvent, rule.delay, now);
      result.checked += subjects.length;
      for (const subject of subjects) {
        const recipients = await this.recipients(organizationId, rule.recipient as EscalationRecipient, subject.personId);
        for (const recipient of recipients) {
          const outcome = await this.deliver({ organizationId, ruleId: rule.id, event: rule.event as EscalationEvent, channel: rule.channel as EscalationChannel, subject, recipientId: recipient, now });
          if (outcome) result[outcome] += 1;
        }
      }
    }
    return result;
  }

  private async subjects(organizationId: string, event: EscalationEvent, delay: number, now: Date): Promise<Subject[]> {
    const since = new Date(now.getTime() - LOOK_BACK_MS);
    if (event === 'overdue') {
      const rows = await this.prisma.assignment.findMany({
        where: { organizationId, deletedAt: null, status: 'assigned', userId: { not: null }, dueAt: { lte: new Date(now.getTime() - delay * DAY_MS) }, course: { deletedAt: null }, user: { status: 'active', deletedAt: null } },
        orderBy: { dueAt: 'desc' }, take: MAX_SUBJECTS_PER_RULE,
        select: { id: true, userId: true, dueAt: true, course: { select: { title: true } }, user: { select: { firstName: true, lastName: true } } },
      });
      return rows.flatMap((row) => (row.userId && row.user && row.dueAt
        ? [{ key: `assignment:${row.id}`, personId: row.userId, data: { name: fullName(row.user), title: row.course.title, date: dateText(row.dueAt), score: null }, link: '/admin/assignments' }]
        : []));
    }
    if (event === 'missed') {
      const rows = await this.prisma.checklistSession.findMany({
        where: { organizationId, deletedAt: null, status: 'scheduled', scheduledAt: { lte: new Date(now.getTime() - delay * MINUTE_MS), gte: since }, observer: { status: 'active', deletedAt: null } },
        orderBy: { scheduledAt: 'desc' }, take: MAX_SUBJECTS_PER_RULE,
        select: { id: true, observerId: true, scheduledAt: true, observer: { select: { firstName: true, lastName: true } }, instance: { select: { checklist: { select: { title: true } } } } },
      });
      return rows.flatMap((row) => (row.scheduledAt
        ? [{ key: `session:${row.id}`, personId: row.observerId, data: { name: fullName(row.observer), title: row.instance.checklist.title, date: dateText(row.scheduledAt), score: null }, link: '/admin/checklist-sessions' }]
        : []));
    }
    if (event === 'viol') {
      const rows = await this.prisma.checklistInstance.findMany({
        where: { organizationId, deletedAt: null, status: 'completed', scored: true, percentage: { lt: 60 }, guestName: null, completedAt: { lte: new Date(now.getTime() - delay * MINUTE_MS), gte: since }, user: { status: 'active', deletedAt: null } },
        orderBy: { completedAt: 'desc' }, take: MAX_SUBJECTS_PER_RULE,
        select: { id: true, userId: true, percentage: true, completedAt: true, user: { select: { firstName: true, lastName: true } }, checklist: { select: { title: true } } },
      });
      return rows.map((row) => ({ key: `instance:${row.id}`, personId: row.userId, data: { name: fullName(row.user), title: row.checklist.title, date: dateText(row.completedAt ?? now), score: row.percentage }, link: `/admin/checklist-sessions` }));
    }
    const rows = await this.prisma.certificate.findMany({
      where: { organizationId, deletedAt: null, status: 'issued', validUntil: { gt: now, lte: new Date(now.getTime() + delay * DAY_MS) }, OR: [{ course: { deletedAt: null } }, { longread: { deletedAt: null } }], user: { status: 'active', deletedAt: null } },
      orderBy: { validUntil: 'asc' }, take: MAX_SUBJECTS_PER_RULE,
      select: { id: true, userId: true, validUntil: true, course: { select: { title: true } }, longread: { select: { title: true } }, user: { select: { firstName: true, lastName: true } } },
    });
    return rows.flatMap((row) => (row.validUntil
      ? [{ key: `certificate:${row.id}:${dateText(row.validUntil)}`, personId: row.userId, data: { name: fullName(row.user), title: certificateTitle(row), date: dateText(row.validUntil), score: null }, link: '/admin/certificates' }]
      : []));
  }

  /** Who is told: the person, the head or deputy of their department (looking up the tree), or every administrator. */
  private async recipients(organizationId: string, kind: EscalationRecipient, personId: string): Promise<string[]> {
    if (kind === 'user') return [personId];
    if (kind === 'admin') {
      const admins = await this.prisma.membership.findMany({ where: { organizationId, role: 'admin', user: { status: 'active', deletedAt: null } }, select: { userId: true } });
      return [...new Set(admins.map((row) => row.userId))].filter((id) => id !== personId || admins.length === 1);
    }
    const now = new Date();
    const membership = await this.prisma.departmentMembership.findFirst({
      where: { organizationId, userId: personId, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      select: { departmentId: true },
    });
    let departmentId: string | null = membership?.departmentId ?? null;
    const type = kind === 'head' ? 'DIRECT' : 'FUNCTIONAL';
    for (let depth = 0; departmentId && depth < 12; depth += 1) {
      const managers = await this.prisma.departmentManager.findMany({
        where: { organizationId, departmentId, type, userId: { not: personId }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }], user: { status: 'active', deletedAt: null } },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        select: { userId: true },
      });
      if (managers.length > 0) return [...new Set(managers.map((row) => row.userId))];
      const department: { parentId: string | null } | null = await this.prisma.department.findFirst({ where: { id: departmentId, organizationId }, select: { parentId: true } });
      departmentId = department?.parentId ?? null;
    }
    return [];
  }

  /** Writes the journal line first (a repeat run hits the unique key and stops), then sends. */
  private async deliver(message: Delivery): Promise<'sent' | 'skipped' | 'failed' | null> {
    const { organizationId, ruleId, event, channel, subject, recipientId, now } = message;
    let logId: string;
    try {
      const created = await this.prisma.escalationLog.create({
        data: { organizationId, ruleId, event, channel, recipientId, subjectKey: subject.key, status: 'sent', data: { ...subject.data, personId: subject.personId }, createdAt: now },
        select: { id: true },
      });
      logId = created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
      throw error;
    }
    const finish = async (status: 'sent' | 'skipped' | 'failed', reason: string | null) => {
      if (status !== 'sent') await this.prisma.escalationLog.update({ where: { id: logId }, data: { status, reason } });
      return status;
    };

    const recipient = await this.prisma.user.findFirst({ where: { id: recipientId, organizationId, status: 'active', deletedAt: null }, select: { id: true, email: true, locale: true } });
    if (!recipient) return finish('skipped', 'recipient_unavailable');
    const { matrix } = await this.getPreferences(recipientId, organizationId);
    const column = preferenceColumn(event);
    const row = matrix[channel === 'app' ? 'app' : channel === 'mail' ? 'mail' : 'tg'];
    if (row[column] === 0) return finish('skipped', 'channel_off');

    const letter = escalationLetter(await loadCustomTexts(this.prisma, organizationId), event, recipient.locale, subject.data);
    try {
      if (channel === 'app') {
        await this.prisma.notification.create({
          data: { organizationId, userId: recipientId, type: `escalation_${event}`, link: subject.link, data: { event, ...subject.data } },
        });
      } else if (channel === 'mail') {
        if (!isMailConfigured()) return finish('failed', 'mail_not_configured');
        await sendMail({ to: recipient.email, subject: letter.subject, text: letter.text });
      } else {
        if (!isTelegramConfigured()) return finish('failed', 'telegram_not_configured');
        const link = await this.prisma.userTelegramLink.findUnique({ where: { userId: recipientId }, select: { chatId: true } });
        if (!link) return finish('skipped', 'not_linked');
        await telegramGateway.send(link.chatId, letter.telegram);
      }
    } catch {
      return finish('failed', 'send_failed');
    }
    return finish('sent', null);
  }
}
