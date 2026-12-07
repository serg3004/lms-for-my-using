import { longreadLanguageSchema, type LongreadLanguage } from '@lms/shared/longread-translations';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { learningHistorySchema } from '@lms/shared/longread-progress';

import { PrismaService } from '../../database/prisma.service.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { ManagerTeamScope, isManagerTeamScoped, type TeamScopeActor } from '../manager-team-scope/public.js';
import { LongreadAssignmentsService } from './longread-assignments.service.js';
import { isMetricInteractive, LongreadInteractionsService } from './longread-interactions.service.js';
import { visibleMetricBlocks } from './longread-metric-block.js';
import type { SnapshotChapter } from './longread-publish-check.js';
import { longreadSettingsSchema } from './longreads.schemas.js';

type Actor = CourseScopedUser & TeamScopeActor;
type Status = 'not_started' | 'in_progress' | 'completed';
type Row = { key: string; language?: LongreadLanguage; userId: string; status: Status; percent: number; chapter: string | null; startedAt: Date | null; completedAt: Date | null; updatedAt: Date | null; chapters: Record<string, { enteredAt: string; completedAt?: string }> };

/** `place`: every place, the longread read on its own, or one course (its id). */
export const analyticsQuerySchema = z.object({
  place: z.union([z.literal('all'), z.literal('standalone'), z.string().uuid()]).default('all'),
  language: longreadLanguageSchema.optional(),
  /** PR 641: the list of readers can be narrowed by part of the name and by status; the numbers above it never change. */
  search: z.string().trim().max(100).optional(), status: z.enum(['not_started', 'in_progress', 'completed']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1), perPage: z.coerce.number().int().min(1).max(100).default(25),
}).strict();
export const analyticsExportSchema = z.object({
  place: z.union([z.literal('all'), z.literal('standalone'), z.string().uuid()]).default('all'),
  language: longreadLanguageSchema.optional(),
  locale: z.enum(['en', 'ru', 'kk', 'zh']).default('ru'),
}).strict();
export type AnalyticsQuery = z.output<typeof analyticsQuerySchema>;

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
};
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const limit = 5000;

/**
 * PR 553: analytics of one longread, by the place it is read in: on its own (reading rows) or in a course (progress of the
 * lesson that holds it). Numbers of different places are never mixed: "all" is the sum of the places. A manager sees only
 * the people of their team, an instructor only the courses they teach.
 */
@Injectable()
export class LongreadAnalyticsService {
  private readonly teamScope = new ManagerTeamScope();

  constructor(private readonly prisma: PrismaService, private readonly assignments: LongreadAssignmentsService, private readonly policy: CourseAccessPolicy, private readonly interactions: LongreadInteractionsService) {}

  private async load(longreadId: string, actor: Actor) {
    const longread = await this.assignments.assertCanManage(longreadId, actor);
    const organizationId = actor.organizationId;
    const userWhere: Prisma.UserWhereInput = { deletedAt: null, ...(isManagerTeamScoped(actor) ? this.teamScope.user(actor) : {}) };
    const courseFilter: Prisma.CourseWhereInput = this.policy.isInstructorScoped(actor) ? this.policy.courseWhere(actor) : { deletedAt: null };
    const document = await this.prisma.longreadDocument.findFirst({ where: { longreadId, organizationId }, select: { publishedRevision: { select: { number: true, snapshot: true, settings: true } } } });
    const grading = longreadSettingsSchema.shape.grading.safeParse((document?.publishedRevision?.settings as { grading?: unknown } | null)?.grading);
    const snapshot = (document?.publishedRevision?.snapshot ?? []) as SnapshotChapter[];
    const chapters = snapshot.filter((chapter) => !chapter.hidden).map(({ anchor, title, blocks }) => ({ anchor, title, blocks: visibleMetricBlocks({ anchor, blocks: blocks ?? [] }) }));
    const placements = await this.prisma.longreadPlacement.findMany({
      where: { longreadId, organizationId, deletedAt: null, lesson: { deletedAt: null }, course: courseFilter },
      select: { courseId: true, lessonId: true, course: { select: { title: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const [standalone, progress, assigned] = await Promise.all([
      this.prisma.longreadReading.findMany({
        where: { longreadId, organizationId, user: userWhere }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: limit,
        select: { userId: true, status: true, score: true, createdAt: true, updatedAt: true, completedAt: true, longreadReadingState: true },
      }),
      placements.length ? this.prisma.progress.findMany({
        where: { organizationId, deletedAt: null, lessonId: { in: placements.map((place) => place.lessonId) }, user: userWhere }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: limit,
        select: { userId: true, courseId: true, status: true, score: true, createdAt: true, updatedAt: true, completedAt: true, longreadReadingState: true },
      }) : Promise.resolve([]),
      this.prisma.longreadAssignment.findMany({ where: { longreadId, organizationId, user: userWhere }, select: { userId: true }, take: limit }),
    ]);
    const toRow = (key: string, item: { userId: string; status: string; score: number | null; createdAt: Date; updatedAt: Date; completedAt: Date | null; longreadReadingState: unknown }): Row => {
      const state = (item.longreadReadingState ?? {}) as { version?: number; chapter?: string; learning?: unknown; language?: unknown };
      const parsed = learningHistorySchema.safeParse(state.learning);
      const chaptersRead = parsed.success ? parsed.data[String(state.version)]?.chapters ?? {} : {};
      const completed = item.status === 'completed';
      return { key, language: longreadLanguageSchema.safeParse(state.language).data, userId: item.userId, status: completed ? 'completed' : 'in_progress', percent: completed ? 100 : item.score ?? 0, chapter: state.chapter ?? null,
        startedAt: item.createdAt, completedAt: item.completedAt, updatedAt: item.updatedAt, chapters: chaptersRead };
    };
    const rows: Row[] = [...standalone.map((item) => toRow('standalone', item)), ...progress.map((item) => toRow(item.courseId, item))];
    const reading = new Set(standalone.map((item) => item.userId));
    const waiting: Row[] = assigned.filter((item) => !reading.has(item.userId)).map((item) => ({ key: 'standalone', userId: item.userId, status: 'not_started' as const, percent: 0, chapter: null, startedAt: null, completedAt: null, updatedAt: null, chapters: {} }));
    return { longread, version: document?.publishedRevision?.number ?? null, chapters, placements, rows: [...rows, ...waiting], gradedBy: grading.success && grading.data?.mode === 'test' ? grading.data.assessmentId : null, userWhere };
  }

  async analytics(longreadId: string, actor: Actor, query: AnalyticsQuery, exportAll = false) {
    const data = await this.load(longreadId, actor);
    const organizationId = actor.organizationId;
    const titles = new Map(data.placements.map((place) => [place.courseId, place.course.title]));
    if (query.place !== 'all' && query.place !== 'standalone' && !titles.has(query.place)) throw new NotFoundException('Place not found');
    const keys = ['standalone', ...titles.keys()];
    const summarize = (rows: Row[]) => {
      const completed = rows.filter((row) => row.status === 'completed').length, inProgress = rows.filter((row) => row.status === 'in_progress').length;
      const started = completed + inProgress;
      return { readers: rows.length, completed, inProgress, notStarted: rows.length - started, completionPercent: share(completed, rows.length),
        averageProgress: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.percent, 0) / rows.length) : 0,
        medianSecondsToFinish: median(rows.filter((row) => row.completedAt && row.startedAt).map((row) => Math.max(0, Math.round((row.completedAt!.getTime() - row.startedAt!.getTime()) / 1000)))) };
    };
    const inPlace = (rows: Row[]) => query.place === 'all' ? rows : rows.filter((row) => row.key === query.place);
    const selected = query.language ? data.rows.filter((row) => row.language === query.language) : data.rows;
    const rows = inPlace(selected);
    const places = keys.map((key) => ({ key, kind: key === 'standalone' ? 'standalone' as const : 'course' as const, title: key === 'standalone' ? null : titles.get(key)!, ...summarize(selected.filter((row) => row.key === key)) }));

    const funnel = data.chapters.map((chapter) => {
      const entered = rows.filter((row) => row.chapters[chapter.anchor]).length;
      const done = rows.filter((row) => row.chapters[chapter.anchor]?.completedAt);
      return { anchor: chapter.anchor, title: chapter.title, entered, completed: done.length, medianSeconds: median(done.map((row) => {
        const item = row.chapters[chapter.anchor]!; return Math.max(0, Math.round((Date.parse(item.completedAt!) - Date.parse(item.enteredAt)) / 1000));
      })) };
    });

    const courseIds = query.place === 'all' ? [...titles.keys()] : query.place === 'standalone' ? [] : [query.place];
    const attemptPlace: Prisma.AssessmentAttemptWhereInput = query.place === 'standalone' ? { courseId: null } : query.place === 'all' ? { OR: [{ courseId: null }, { courseId: { in: courseIds } }] } : { courseId: { in: courseIds } };
    const [allAttempts, interactions] = await Promise.all([this.prisma.assessmentAttempt.findMany({
      where: { organizationId, deletedAt: null, countsTowardResults: true, status: 'completed', ...attemptPlace, assessment: { longreadId, deletedAt: null }, user: { deletedAt: null, ...(isManagerTeamScoped(actor) ? this.teamScope.user(actor) : {}) } },
      select: { assessmentId: true, userId: true, courseId: true, passed: true, percentage: true, assessment: { select: { title: true } } }, take: limit,
    }), this.interactions.metrics(longreadId, actor, query.place === 'all' ? keys : [query.place], query.language)]);
    const activeSeconds = new Map<string, number>();
    const eventsByBlock = new Map<string, Record<string, number>>();
    for (const row of interactions.totals) {
      const count = row._sum.total ?? 0;
      if (row.event === 'seconds') {
        activeSeconds.set(row.chapter, count);
      } else {
        const key = `${row.chapter}:${row.blockId}`;
        const events = eventsByBlock.get(key) ?? {};
        events[row.event] = count;
        eventsByBlock.set(key, events);
      }
    }
    const exits = new Map(interactions.exits.map((row) => [`${row.chapter}:${row.blockId}`, row._count._all]));
    const engagement = {
      time: data.chapters.map(({ anchor, title }) => ({ anchor, title, seconds: activeSeconds.get(anchor) ?? 0 })).sort((a, b) => b.seconds - a.seconds),
      blocks: data.chapters.flatMap(({ anchor, title, blocks }) => blocks.flatMap((block, index) => {
        const id = block.metricId ?? block.id;
        const key = `${anchor}:${id}`;
        const events = eventsByBlock.get(key) ?? {};
        const left = exits.get(key) ?? 0;
        return id && (Object.keys(events).length || left) ? [{
          id, chapter: title, block: block.title ?? null, number: index + 1, interactive: isMetricInteractive(block),
          opened: events.opened ?? 0, clicked: events.clicked ?? 0, flipped: events.flipped ?? 0,
          marker: events.marker ?? 0, step: events.step ?? 0, animation: events.animation ?? 0, left,
        }] : [];
      })),
    };
    const includedReaders = new Set(rows.map((row) => `${row.userId}:${row.key}`));
    const attempts = query.language ? allAttempts.filter((attempt) => includedReaders.has(`${attempt.userId}:${attempt.courseId ?? 'standalone'}`)) : allAttempts;
    const exercises = [...new Map(attempts.map((attempt) => [attempt.assessmentId, attempt.assessment.title])).entries()].map(([assessmentId, title]) => {
      const mine = attempts.filter((attempt) => attempt.assessmentId === assessmentId);
      return { assessmentId, title, attempts: mine.length, people: new Set(mine.map((attempt) => attempt.userId)).size, passed: mine.filter((attempt) => attempt.passed).length,
        averagePercent: Math.round(mine.reduce((sum, attempt) => sum + attempt.percentage, 0) / mine.length) };
    }).sort((a, b) => a.title.localeCompare(b.title));

    // PR 555: when the longread is graded by a test, the grade is the last final result of that test in the same place.
    const grades = new Map<string, { percent: number; passed: boolean }>();
    let gradingTest: { assessmentId: string; title: string } | null = null;
    if (data.gradedBy) {
      const test = await this.prisma.assessment.findFirst({ where: { id: data.gradedBy, organizationId, longreadId, deletedAt: null }, select: { id: true, title: true } });
      if (test) {
        gradingTest = { assessmentId: test.id, title: test.title };
        const finals = await this.prisma.assessmentAttempt.findMany({
          where: { organizationId, assessmentId: test.id, deletedAt: null, countsTowardResults: true, status: 'completed', user: data.userWhere },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: limit, select: { userId: true, courseId: true, percentage: true, passed: true },
        });
        for (const attempt of finals) { const key = `${attempt.userId}:${attempt.courseId ?? 'standalone'}`; if (!grades.has(key)) grades.set(key, { percent: Math.round(attempt.percentage), passed: attempt.passed }); }
      }
    }
    const gradeOf = (row: Row) => gradingTest ? grades.get(`${row.userId}:${row.key}`) ?? null : null;
    const graded = rows.map(gradeOf).filter((grade): grade is { percent: number; passed: boolean } => grade !== null);
    const gradingSummary = gradingTest ? { ...gradingTest, graded: graded.length, passed: graded.filter((grade) => grade.passed).length, averagePercent: graded.length ? Math.round(graded.reduce((sum, grade) => sum + grade.percent, 0) / graded.length) : 0 } : null;

    let listed = query.status ? rows.filter((row) => row.status === query.status) : rows;
    const needle = query.search?.trim().toLowerCase();
    if (needle) {
      const names = await this.people(organizationId, [...new Set(listed.map((row) => row.userId))]);
      listed = listed.filter((row) => (names.get(row.userId)?.name ?? '').toLowerCase().includes(needle));
    }
    const sorted = [...listed].sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0) || a.userId.localeCompare(b.userId));
    const slice = exportAll ? sorted : sorted.slice((query.page - 1) * query.perPage, query.page * query.perPage);
    const people = await this.people(organizationId, slice.map((row) => row.userId));
    const chapterTitle = new Map(data.chapters.map((chapter) => [chapter.anchor, chapter.title]));
    return {
      longread: { id: data.longread.id, title: data.longread.title, version: data.version }, place: query.place, places, summary: summarize(rows), grading: gradingSummary, chapters: funnel, exercises, engagement,
      readers: {
        total: listed.length, page: query.page, perPage: query.perPage,
        items: slice.map((row) => ({
          userId: row.userId, name: people.get(row.userId)?.name ?? '', department: people.get(row.userId)?.department ?? null, place: row.key === 'standalone' ? null : { courseId: row.key, title: titles.get(row.key)! },
          status: row.status, percent: row.percent, chapter: row.chapter ? chapterTitle.get(row.chapter) ?? null : null, startedAt: row.startedAt, updatedAt: row.updatedAt, completedAt: row.completedAt, grade: gradeOf(row),
        })),
      },
    };
  }

  private async people(organizationId: string, ids: string[]) {
    const [users, memberships] = await Promise.all([
      this.prisma.user.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, firstName: true, lastName: true, email: true } }),
      this.prisma.departmentMembership.findMany({ where: { organizationId, userId: { in: ids }, isPrimary: true, effectiveTo: null }, select: { userId: true, department: { select: { name: true } } } }),
    ]);
    const department = new Map(memberships.map((row) => [row.userId, row.department.name]));
    return new Map(users.map((user) => [user.id, { name: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email, department: department.get(user.id) ?? null }]));
  }

  /** The same numbers as the page, as a workbook: summary, chapters, exercises and the full list of readers. */
  async exportXlsx(longreadId: string, actor: Actor, place: AnalyticsQuery['place'], locale: keyof typeof labels, language?: LongreadLanguage) {
    const all = await this.analytics(longreadId, actor, { place, page: 1, perPage: 100, language }, true);
    const items = all.readers.items;
    const engagementText = engagementLabels[locale];
    const text = labels[locale];
    const placeName = (value: string, title: string | null) => value === 'standalone' ? text.standalone : title ?? '';
    const workbook = new ExcelJS.Workbook();
    const sheet = (name: string, headers: string[], rows: (string | number | null)[][]) => {
      const worksheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
      worksheet.columns = headers.map((header) => ({ header, width: Math.max(16, header.length + 4) }));
      worksheet.getRow(1).font = { bold: true };
      rows.forEach((row) => worksheet.addRow(row));
    };
    sheet(text.sheetSummary, [text.place, text.readers, text.completed, text.inProgress, text.notStarted, text.completion, text.averageProgress],
      [...all.places.filter((item) => place === 'all' || item.key === place).map((item) => [placeName(item.key, item.title), item.readers, item.completed, item.inProgress, item.notStarted, item.completionPercent, item.averageProgress]),
        [text.total, all.summary.readers, all.summary.completed, all.summary.inProgress, all.summary.notStarted, all.summary.completionPercent, all.summary.averageProgress]]);
    sheet(text.sheetChapters, [text.chapter, text.entered, text.finished, text.medianMinutes], all.chapters.map((row) => [row.title, row.entered, row.completed, row.medianSeconds === null ? null : Math.round(row.medianSeconds / 6) / 10]));
    sheet(text.sheetExercises, [text.exercise, text.attempts, text.people, text.passed, text.averageScore], all.exercises.map((row) => [row.title, row.attempts, row.people, row.passed, row.averagePercent]));
    sheet(text.sheetReaders, [text.employee, text.department, text.place, text.status, text.progress, text.lastChapter, ...(all.grading ? [text.grade] : []), text.startedAt, text.finishedAt],
      items.map((row) => [row.name, row.department, row.place ? row.place.title : text.standalone, text.statuses[row.status], row.percent, row.chapter, ...(all.grading ? [row.grade ? row.grade.percent : null] : []), row.startedAt ? row.startedAt.toISOString() : null, row.completedAt ? row.completedAt.toISOString() : null]));
    sheet(engagementText.time, [text.chapter, engagementText.minutes],
      all.engagement.time.map((row) => [row.title, Math.round(row.seconds / 6) / 10]));
    const blockName = (row: { block: string | null; number: number }) => row.block || `${engagementText.block} ${row.number}`;
    sheet(engagementText.opens, [text.chapter, engagementText.block, engagementText.opened, engagementText.clicked, engagementText.flipped, engagementText.marker, engagementText.step, engagementText.animation],
      all.engagement.blocks.filter((row) => row.interactive && (row.opened || row.clicked || row.flipped || row.marker || row.step || row.animation))
        .map((row) => [row.chapter, blockName(row), row.opened, row.clicked, row.flipped, row.marker, row.step, row.animation]));
    sheet(engagementText.exits, [text.chapter, engagementText.block, engagementText.exits],
      all.engagement.blocks.filter((row) => row.left).sort((a, b) => b.left - a.left).map((row) => [row.chapter, blockName(row), row.left]));
    return { file: Buffer.from(await workbook.xlsx.writeBuffer()), title: all.longread.title };
  }
}

const labels = {
  en: { grade: 'Test score, %', sheetSummary: 'Summary', sheetChapters: 'Chapters', sheetExercises: 'Exercises', sheetReaders: 'Readers', place: 'Place', standalone: 'On its own', total: 'Total', readers: 'Readers', completed: 'Finished', inProgress: 'Reading', notStarted: 'Not started', completion: 'Completion (%)', averageProgress: 'Average progress (%)', chapter: 'Chapter', entered: 'Opened', finished: 'Finished', medianMinutes: 'Median time to finish (min)', exercise: 'Exercise', attempts: 'Attempts', people: 'People', passed: 'Passed', averageScore: 'Average score (%)', employee: 'Employee', department: 'Department', status: 'Status', progress: 'Progress (%)', lastChapter: 'Chapter now', startedAt: 'Started (UTC)', finishedAt: 'Finished (UTC)', statuses: { not_started: 'Not started', in_progress: 'Reading', completed: 'Finished' } },
  ru: { grade: 'Оценка по тесту, %', sheetSummary: 'Сводка', sheetChapters: 'Главы', sheetExercises: 'Упражнения', sheetReaders: 'Кто читает', place: 'Место', standalone: 'Самостоятельно', total: 'Итого', readers: 'Читателей', completed: 'Прочитали', inProgress: 'Читают', notStarted: 'Не начали', completion: 'Завершили (%)', averageProgress: 'Средний прогресс (%)', chapter: 'Глава', entered: 'Открыли', finished: 'Прошли', medianMinutes: 'Медианное время до завершения (мин)', exercise: 'Упражнение', attempts: 'Попытки', people: 'Человек', passed: 'Сдали', averageScore: 'Средний балл (%)', employee: 'Сотрудник', department: 'Подразделение', status: 'Статус', progress: 'Прогресс (%)', lastChapter: 'Сейчас в главе', startedAt: 'Начал (UTC)', finishedAt: 'Закончил (UTC)', statuses: { not_started: 'Не начал', in_progress: 'Читает', completed: 'Прочитал' } },
  kk: { grade: 'Тест бағасы, %', sheetSummary: 'Жиынтық', sheetChapters: 'Тараулар', sheetExercises: 'Жаттығулар', sheetReaders: 'Кім оқиды', place: 'Орны', standalone: 'Өз бетінше', total: 'Барлығы', readers: 'Оқырмандар', completed: 'Оқып бітірді', inProgress: 'Оқып жатыр', notStarted: 'Бастаған жоқ', completion: 'Аяқтау (%)', averageProgress: 'Орташа прогресс (%)', chapter: 'Тарау', entered: 'Ашты', finished: 'Өтті', medianMinutes: 'Аяқтауға кеткен медиан уақыт (мин)', exercise: 'Жаттығу', attempts: 'Талпыныстар', people: 'Адам', passed: 'Тапсырды', averageScore: 'Орташа ұпай (%)', employee: 'Қызметкер', department: 'Бөлімше', status: 'Мәртебе', progress: 'Прогресс (%)', lastChapter: 'Қазіргі тарау', startedAt: 'Бастады (UTC)', finishedAt: 'Аяқтады (UTC)', statuses: { not_started: 'Бастаған жоқ', in_progress: 'Оқып жатыр', completed: 'Оқып бітірді' } },
  zh: { grade: '测试成绩，%', sheetSummary: '汇总', sheetChapters: '章节', sheetExercises: '练习', sheetReaders: '阅读者', place: '位置', standalone: '独立阅读', total: '合计', readers: '阅读人数', completed: '已读完', inProgress: '阅读中', notStarted: '未开始', completion: '完成率 (%)', averageProgress: '平均进度 (%)', chapter: '章节', entered: '打开', finished: '读完', medianMinutes: '完成用时中位数（分钟）', exercise: '练习', attempts: '作答次数', people: '人数', passed: '通过', averageScore: '平均得分 (%)', employee: '员工', department: '部门', status: '状态', progress: '进度 (%)', lastChapter: '当前章节', startedAt: '开始 (UTC)', finishedAt: '完成 (UTC)', statuses: { not_started: '未开始', in_progress: '阅读中', completed: '已读完' } },
} as const;

const engagementLabels = {
  en: { time: 'Where readers spend time', minutes: 'Active time (min)', opens: 'What readers open', exits: 'Where readers stop', block: 'Block', opened: 'Opened', clicked: 'Clicks', flipped: 'Card flips', marker: 'Marker clicks', step: 'Steps', animation: 'Animation plays' },
  ru: { time: 'Где задерживаются', minutes: 'Активное время (мин)', opens: 'Что открывают', exits: 'Где бросают', block: 'Блок', opened: 'Открытия', clicked: 'Клики', flipped: 'Перевороты карточек', marker: 'Нажатия меток', step: 'Шаги', animation: 'Просмотры анимации' },
  kk: { time: 'Қай жерде кідіреді', minutes: 'Белсенді уақыт (мин)', opens: 'Нені ашады', exits: 'Қай жерде тоқтайды', block: 'Блок', opened: 'Ашулар', clicked: 'Басулар', flipped: 'Карточканы аудару', marker: 'Белгіні басу', step: 'Қадамдар', animation: 'Анимацияны көру' },
  zh: { time: '读者在哪里停留', minutes: '活跃时长（分钟）', opens: '读者打开的内容', exits: '读者在哪里离开', block: '内容块', opened: '打开次数', clicked: '点击次数', flipped: '翻卡次数', marker: '标记点击', step: '步骤次数', animation: '动画播放' },
} as const;
