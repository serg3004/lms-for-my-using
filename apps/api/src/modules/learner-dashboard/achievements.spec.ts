import { jest } from '@jest/globals';

import { achievements, streakDays } from './achievements.js';
import { AchievementsService } from './achievements.service.js';

const at = (date: string) => new Date(`${date}T10:00:00Z`);
const now = at('2026-03-10');

describe('achievements', () => {
  it('counts a streak back from today or from yesterday, and breaks it at a gap', () => {
    expect(streakDays([at('2026-03-10'), at('2026-03-09'), at('2026-03-08'), at('2026-03-06')], now)).toBe(3);
    expect(streakDays([at('2026-03-09')], now)).toBe(1);
    expect(streakDays([at('2026-03-08')], now)).toBe(0);
  });

  it('turns what was done into experience, a level and badges', () => {
    const result = achievements({ lessons: [at('2026-03-10')], longreads: [at('2026-03-09')], tests: [{ at: at('2026-03-08'), percentage: 100 }], checklists: [{ at: at('2026-03-08'), percentage: 80 }], authored: 0 }, now);
    expect(result).toMatchObject({ xp: 170, level: 2, toNext: 130, streak: 3 });
    expect(result.badges.filter((badge) => badge.earned).map((badge) => badge.id)).toEqual(['first', 'reader', 'perfect', 'streak']);
  });

  it('starts empty', () => {
    const result = achievements({ lessons: [], longreads: [], tests: [], checklists: [], authored: 0 }, now);
    expect(result).toMatchObject({ xp: 0, level: 1, toNext: 150, streak: 0 });
    expect(result.badges.some((badge) => badge.earned)).toBe(false);
  });

  it('reads only the own rows of the organization and counts a test once', async () => {
    const rows = <T>(value: T) => jest.fn<(input: unknown) => Promise<T>>().mockResolvedValue(value);
    const prisma = {
      progress: { findMany: rows([]) }, longreadReading: { findMany: rows([]) },
      assessmentAttempt: { findMany: rows([{ assessmentId: 'a', completedAt: at('2026-03-09'), percentage: 70 }, { assessmentId: 'a', completedAt: at('2026-03-08'), percentage: 100 }]) },
      checklistInstance: { findMany: rows([{ completedAt: at('2026-03-09'), percentage: 100, scored: false }]) },
      longread: { count: rows(2) },
    };
    const result = await new AchievementsService(prisma as never).mine({ id: 'user-1', organizationId: 'org-1' });
    expect(result.xp).toBe(60 + 20 + 30);
    expect(result.badges.find((badge) => badge.id === 'checker')?.earned).toBe(false);
    for (const query of [prisma.progress.findMany, prisma.longreadReading.findMany, prisma.assessmentAttempt.findMany, prisma.checklistInstance.findMany]) {
      expect(query.mock.calls[0]![0]).toMatchObject({ where: { organizationId: 'org-1', userId: 'user-1' } });
    }
  });
});
