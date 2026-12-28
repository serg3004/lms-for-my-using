/** What a person has done, counted into experience, a level, a streak of days and badges. Nothing is stored. */
export type AchievementFacts = {
  lessons: Date[];
  longreads: Date[];
  tests: { at: Date; percentage: number }[];
  checklists: { at: Date; percentage: number }[];
  authored: number;
};

const LEVEL_XP = 150;
const day = (date: Date) => Math.floor(date.getTime() / 86_400_000);

/** Days in a row with something done, counted back from today (or from yesterday while today is still empty). */
export function streakDays(dates: Date[], now: Date) {
  const days = new Set(dates.map(day));
  let current = days.has(day(now)) ? day(now) : day(now) - 1;
  let length = 0;
  for (; days.has(current); current -= 1) length += 1;
  return length;
}

export function achievements(facts: AchievementFacts, now = new Date()) {
  const perfect = facts.tests.filter((test) => test.percentage === 100).length;
  const xp = facts.lessons.length * 10 + facts.longreads.length * 50 + facts.tests.length * 60 + perfect * 20 + facts.checklists.length * 30;
  const streak = streakDays([...facts.lessons, ...facts.longreads, ...facts.tests.map((item) => item.at), ...facts.checklists.map((item) => item.at)], now);
  const level = 1 + Math.floor(xp / LEVEL_XP);
  const earned: Record<string, boolean> = {
    first: xp > 0,
    reader: facts.longreads.length > 0,
    perfect: perfect > 0,
    checker: facts.checklists.some((item) => item.percentage === 100),
    tenLessons: facts.lessons.length >= 10,
    streak: streak >= 3,
    level: level >= 3,
    builder: facts.authored > 0,
  };
  return { xp, level, toNext: LEVEL_XP - (xp % LEVEL_XP), levelShare: Math.round(((xp % LEVEL_XP) / LEVEL_XP) * 100), streak, badges: Object.entries(earned).map(([id, done]) => ({ id, earned: done })) };
}
