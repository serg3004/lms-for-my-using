import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import type { SyncSettingsInput } from './org-workspace.schemas.js';

const DAY_MS = 86_400_000;
/** A person who has not signed in for this long is listed among the discrepancies. */
const STALE_DAYS = 90;
const SCHEDULE_MS = { hourly: 3_600_000, daily: DAY_MS, weekly: 7 * DAY_MS } as const;

export type SyncReport = { departmentsWithoutHead: number; peopleWithoutPosition: number; repeatedEmails: number; staleSignIns: number };

/** Stage 28.8: «Импорт и синхронизация»: the settings and the check of the structure for what does not add up. */
@Injectable()
export class OrgSyncService {
  constructor(private readonly prisma: PrismaService) {}

  async get(organizationId: string) {
    const row = await this.prisma.orgSyncSettings.findUnique({
      where: { organizationId },
      select: { source: true, schedule: true, enabled: true, lastCheckedAt: true, report: true },
    });
    return row ?? { source: 'hr', schedule: 'daily', enabled: false, lastCheckedAt: null, report: null };
  }

  async save(organizationId: string, input: SyncSettingsInput) {
    await this.prisma.orgSyncSettings.upsert({ where: { organizationId }, create: { organizationId, ...input }, update: input });
    return this.get(organizationId);
  }

  async check(organizationId: string, now = new Date()) {
    const report = await this.report(organizationId, now);
    const data = { lastCheckedAt: now, report: report as unknown as Prisma.InputJsonValue };
    await this.prisma.orgSyncSettings.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
    return this.get(organizationId);
  }

  /** The background worker: every organization with the automatic check on whose time has come. */
  async runDue(now = new Date()): Promise<number> {
    const rows = await this.prisma.orgSyncSettings.findMany({ where: { enabled: true }, select: { organizationId: true, schedule: true, lastCheckedAt: true } });
    let done = 0;
    for (const row of rows) {
      const every = SCHEDULE_MS[row.schedule as keyof typeof SCHEDULE_MS] ?? DAY_MS;
      if (row.lastCheckedAt && now.getTime() - row.lastCheckedAt.getTime() < every) continue;
      await this.check(row.organizationId, now);
      done += 1;
    }
    return done;
  }

  private async report(organizationId: string, now: Date): Promise<SyncReport> {
    const people = { organizationId, deletedAt: null, status: 'active' as const };
    const before = new Date(now.getTime() - STALE_DAYS * DAY_MS);
    const [departmentsWithoutHead, peopleWithoutPosition, staleSignIns, emails] = await Promise.all([
      this.prisma.department.count({ where: { organizationId, status: 'active', managers: { none: { type: 'DIRECT', effectiveTo: null } } } }),
      this.prisma.user.count({ where: { ...people, departmentMemberships: { none: { effectiveTo: null, positionId: { not: null } } } } }),
      this.prisma.user.count({ where: { ...people, OR: [{ lastLoginAt: { lt: before } }, { lastLoginAt: null, createdAt: { lt: before } }] } }),
      this.prisma.user.findMany({ where: { organizationId, deletedAt: null }, select: { email: true } }),
    ]);
    const seen = new Map<string, number>();
    for (const { email } of emails) {
      if (email) seen.set(email.toLowerCase(), (seen.get(email.toLowerCase()) ?? 0) + 1);
    }
    const repeatedEmails = [...seen.values()].filter((count) => count > 1).length;
    return { departmentsWithoutHead, peopleWithoutPosition, repeatedEmails, staleSignIns };
  }
}
