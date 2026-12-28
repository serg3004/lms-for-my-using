import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { achievements } from './achievements.js';

// A bound on the rows read; far above what a real learning history holds.
const take = 2000;

@Injectable()
export class AchievementsService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(actor: Pick<CurrentUser, 'id' | 'organizationId'>) {
    const own = { organizationId: actor.organizationId, userId: actor.id };
    const done = { ...own, completedAt: { not: null } };
    const newest = { completedAt: 'desc' as const };
    const [lessons, longreads, tests, checklists, authored] = await Promise.all([
      this.prisma.progress.findMany({ where: { ...done, deletedAt: null }, select: { completedAt: true }, orderBy: newest, take }),
      this.prisma.longreadReading.findMany({ where: done, select: { completedAt: true }, orderBy: newest, take }),
      this.prisma.assessmentAttempt.findMany({ where: { ...done, deletedAt: null, passed: true }, select: { completedAt: true, percentage: true, assessmentId: true }, orderBy: newest, take }),
      this.prisma.checklistInstance.findMany({ where: { ...done, deletedAt: null }, select: { completedAt: true, percentage: true, scored: true }, orderBy: newest, take }),
      this.prisma.longread.count({ where: { organizationId: actor.organizationId, createdBy: actor.id, deletedAt: null } }),
    ]);
    // A test counts once, by its best passed attempt: repeating it brings no new experience.
    const best = new Map<string, { at: Date; percentage: number }>();
    for (const test of tests) {
      if ((best.get(test.assessmentId)?.percentage ?? -1) < test.percentage) best.set(test.assessmentId, { at: test.completedAt!, percentage: test.percentage });
    }
    return achievements({
      lessons: lessons.map((row) => row.completedAt!),
      longreads: longreads.map((row) => row.completedAt!),
      tests: [...best.values()],
      checklists: checklists.map((row) => ({ at: row.completedAt!, percentage: row.scored ? row.percentage : 0 })),
      authored,
    });
  }
}
