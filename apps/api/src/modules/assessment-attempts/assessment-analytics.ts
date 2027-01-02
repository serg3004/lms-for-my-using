import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';

const frozenQuestionFields = frozenAssessmentQuestionSchema.pick({ title: true, text: true, options: true, topic: true });
const analyticsAnswerSnapshot = z.object({ question: z.object(frozenQuestionFields.shape) });

export const assessmentAnalyticsCards = z.array(z.object({
  id: z.enum(['passRate', 'average', 'distribution', 'difficulty', 'traps', 'duration', 'trend', 'departments', 'employees', 'topics']),
  enabled: z.boolean(),
})).max(10).refine((cards) => new Set(cards.map(({ id }) => id)).size === cards.length);

export const assessmentAnalyticsQuery = z.object({
  place: z.enum(['all', 'standalone', 'course', 'longread']).default('all'),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  departmentId: z.guid().optional(),
  groupId: z.guid().optional(),
  userId: z.guid().optional(),
  attemptId: z.guid().optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
}).refine(({ from, to }) => !from || !to || from <= to);

export type AssessmentAnalyticsQuery = z.infer<typeof assessmentAnalyticsQuery>;

export function assessmentAnalyticsPeriod({ from, to }: AssessmentAnalyticsQuery): Prisma.AssessmentAttemptWhereInput {
  if (!from && !to) return {};
  const period = {
    gte: from ? new Date(from) : undefined,
    lt: to ? new Date(Date.parse(to) + 86_400_000) : undefined,
  };
  return { OR: [{ completedAt: period }, { completedAt: null, createdAt: period }] };
}

export const assessmentAnalyticsSelect = {
  id: true, userId: true, score: true, maxScore: true, percentage: true, passed: true,
  startedAt: true, completedAt: true, createdAt: true, courseId: true, placementId: true, longreadRevisionId: true,
  user: { select: {
    firstName: true, lastName: true,
    departmentMemberships: {
      where: { effectiveTo: null, isPrimary: true },
      select: { department: { select: { id: true, name: true } } },
    },
    groupMemberships: {
      where: { deletedAt: null, group: { deletedAt: null } },
      select: { group: { select: { id: true, name: true } } },
    },
  } },
} satisfies Prisma.AssessmentAttemptSelect;

type Attempt = Prisma.AssessmentAttemptGetPayload<{ select: typeof assessmentAnalyticsSelect }>;
type Option = { id: string; text: string | null; isCorrect: boolean };
type Question = { id: string; title: string; text: string | null; topic?: string | null; options: Option[] };

export function analyticsPlace(attempt: Pick<Attempt, 'longreadRevisionId' | 'courseId' | 'placementId'>): 'standalone' | 'course' | 'longread' {
  if (attempt.longreadRevisionId) return 'longread';
  return attempt.courseId || attempt.placementId ? 'course' : 'standalone';
}

function addScore<Key>(groups: Map<Key, { name: string; count: number; sum: number }>, key: Key, name: string, score: number) {
  const group = groups.get(key) ?? { name, count: 0, sum: 0 };
  group.count++;
  group.sum += score;
  groups.set(key, group);
}

function averages<Key>(groups: Map<Key, { name: string; count: number; sum: number }>) {
  return [...groups].map(([id, { name, count, sum }]) => ({ id, name, count, value: Math.round(sum / count) }));
}

/** Stage 28.11: right answers by topic, the weakest first. */
function topicRates(questions: Iterable<{ topic?: string | null; total: number; correct: number }>) {
  const topics = new Map<string, { total: number; correct: number }>();
  for (const question of questions) {
    const name = question.topic?.trim();
    if (!name) continue;
    const found = topics.get(name) ?? { total: 0, correct: 0 };
    topics.set(name, { total: found.total + question.total, correct: found.correct + question.correct });
  }
  return [...topics].map(([name, value]) => ({ name, ...value }))
    .sort((left, right) => left.correct / left.total - right.correct / right.total || left.name.localeCompare(right.name));
}

export type AssessmentAnalyticsAnswer = {
  questionId: string;
  isCorrect: boolean;
  selectedOptionId: string | null;
  selectedOptionIds: Prisma.JsonValue;
  frozenQuestion: Prisma.JsonValue;
  count: number;
};

type ScoreGroups = Map<string, { name: string; count: number; sum: number }>;
type QuestionStats = { topic?: string | null; text: string | null; total: number; correct: number; wrong: Map<string, { text: string | null; count: number }> };
type Row = { id: string; name: string; department: string | null; date: string; place: ReturnType<typeof analyticsPlace>; percentage: number; score: number; maxScore: number; passed: boolean };

const PAGE_SIZE = 25;

/** Everything the attempts add up to, filled one attempt at a time. */
function emptyTally() {
  return {
    places: { standalone: 0, course: 0, longread: 0 },
    distribution: Array<number>(10).fill(0),
    dates: new Map() as ScoreGroups, departments: new Map() as ScoreGroups, employees: new Map() as ScoreGroups,
    departmentOptions: new Map<string, string>(), groupOptions: new Map<string, string>(), employeeOptions: new Map<string, string>(),
    rows: [] as Row[],
    selectedAttemptIds: [] as string[],
    count: 0, passed: 0, totalPercentage: 0, timed: 0, seconds: 0,
  };
}
type Tally = ReturnType<typeof emptyTally>;

const departmentOf = (attempt: Attempt) => attempt.user.departmentMemberships[0]?.department;
const nameOf = (attempt: Attempt) => [attempt.user.lastName, attempt.user.firstName].filter(Boolean).join(' ');

/** The filters list every department, group and person met, whatever is filtered now. */
function noteOptions(tally: Tally, attempt: Attempt) {
  const department = departmentOf(attempt);
  if (department) tally.departmentOptions.set(department.id, department.name);
  tally.employeeOptions.set(attempt.userId, nameOf(attempt));
  for (const { group } of attempt.user.groupMemberships) tally.groupOptions.set(group.id, group.name);
}

function passesFilters(attempt: Attempt, query: AssessmentAnalyticsQuery) {
  if (query.departmentId && departmentOf(attempt)?.id !== query.departmentId) return false;
  if (query.groupId && !attempt.user.groupMemberships.some(({ group }) => group.id === query.groupId)) return false;
  if (query.userId && attempt.userId !== query.userId) return false;
  return !query.attemptId || attempt.id === query.attemptId;
}

function addRow(tally: Tally, attempt: Attempt, date: string, query: AssessmentAnalyticsQuery, allRows: boolean) {
  if (!allRows && (tally.count < (query.page - 1) * PAGE_SIZE || tally.rows.length >= PAGE_SIZE)) return;
  tally.rows.push({
    id: attempt.id, name: nameOf(attempt), department: departmentOf(attempt)?.name ?? null, date, place: analyticsPlace(attempt),
    percentage: attempt.percentage, score: attempt.score, maxScore: attempt.maxScore, passed: attempt.passed,
  });
}

function addTotals(tally: Tally, attempt: Attempt, date: string) {
  tally.count++;
  tally.passed += Number(attempt.passed);
  tally.totalPercentage += attempt.percentage;
  tally.distribution[Math.min(9, Math.floor(attempt.percentage / 10))]!++;
  // A longread attempt has no meaningful duration: it starts when the page is opened.
  if (analyticsPlace(attempt) !== 'longread' && attempt.completedAt && attempt.completedAt >= attempt.startedAt) {
    tally.timed++;
    tally.seconds += (attempt.completedAt.getTime() - attempt.startedAt.getTime()) / 1000;
  }
  const department = departmentOf(attempt);
  addScore(tally.dates, date, date, attempt.percentage);
  addScore(tally.departments, department?.id ?? '', department?.name ?? '', attempt.percentage);
  addScore(tally.employees, attempt.userId, nameOf(attempt), attempt.percentage);
}

function addAttempt(tally: Tally, attempt: Attempt, query: AssessmentAnalyticsQuery, allRows: boolean) {
  noteOptions(tally, attempt);
  if (!passesFilters(attempt, query)) return;
  const place = analyticsPlace(attempt);
  tally.places[place]++;
  if (query.place !== 'all' && query.place !== place) return;
  tally.selectedAttemptIds.push(attempt.id);
  const date = (attempt.completedAt ?? attempt.createdAt).toISOString().slice(0, 10);
  addRow(tally, attempt, date, query, allRows);
  addTotals(tally, attempt, date);
}

/** The frozen question of the answer, or the current one for an old answer without a snapshot. */
function questionOf(answer: AssessmentAnalyticsAnswer, legacy: Map<string, Question>) {
  const snapshot = answer.frozenQuestion === null ? null : analyticsAnswerSnapshot.safeParse(answer.frozenQuestion);
  return snapshot?.success ? snapshot.data.question : legacy.get(answer.questionId);
}

function addAnswer(questions: Map<string, QuestionStats>, answer: AssessmentAnalyticsAnswer, legacy: Map<string, Question>) {
  const question = questionOf(answer, legacy);
  const stats: QuestionStats = questions.get(answer.questionId) ?? { text: question?.title || question?.text || null, total: 0, correct: 0, wrong: new Map(), topic: question?.topic };
  stats.total += answer.count;
  stats.correct += answer.isCorrect ? answer.count : 0;
  const selected = Array.isArray(answer.selectedOptionIds) ? answer.selectedOptionIds : [answer.selectedOptionId];
  for (const option of question?.options ?? []) {
    if (option.isCorrect || !selected.includes(option.id)) continue;
    const wrong = stats.wrong.get(option.id) ?? { text: option.text, count: 0 };
    wrong.count += answer.count;
    stats.wrong.set(option.id, wrong);
  }
  questions.set(answer.questionId, stats);
}

function questionRows(questions: Map<string, QuestionStats>) {
  return [...questions].map(([id, { text, total, correct, wrong }]) => ({
    id, text, total, correct,
    trap: [...wrong].sort(([a, left], [b, right]) => right.count - left.count || a.localeCompare(b))[0]?.[1] ?? null,
  }));
}

const byName = (values: Map<string, string>) => [...values].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
const rankEmployees = (employees: ScoreGroups) => averages(employees).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

export async function summarizeAssessment(
  attempts: Attempt[],
  legacyQuestions: Question[],
  query: AssessmentAnalyticsQuery,
  loadAnswers: (attemptIds: string[]) => Promise<AssessmentAnalyticsAnswer[]>,
  allRows = false,
) {
  const tally = emptyTally();
  for (const attempt of attempts) addAttempt(tally, attempt, query, allRows);

  const legacy = new Map(legacyQuestions.map((question) => [question.id, question]));
  const questions = new Map<string, QuestionStats>();
  const answers = tally.selectedAttemptIds.length ? await loadAnswers(tally.selectedAttemptIds) : [];
  for (const answer of answers) addAnswer(questions, answer, legacy);

  const { count, passed, places, distribution, rows, timed, seconds } = tally;
  const ranking = rankEmployees(tally.employees);
  return {
    count, passed, places, distribution, rows, pageSize: PAGE_SIZE,
    average: count ? Math.round(tally.totalPercentage / count) : null,
    duration: timed ? Math.round(seconds / timed) : null,
    dates: averages(tally.dates).sort((a, b) => a.id.localeCompare(b.id)),
    departments: averages(tally.departments),
    leaders: ranking.slice(0, 5),
    // PR 584: an employee is either a leader or lagging, never both, so a small group shows only the leaders.
    lagging: ranking.slice(Math.max(5, ranking.length - 5)).reverse(),
    topics: topicRates(questions.values()), questions: questionRows(questions),
    filters: { departments: byName(tally.departmentOptions), groups: byName(tally.groupOptions), employees: byName(tally.employeeOptions) },
  };
}
