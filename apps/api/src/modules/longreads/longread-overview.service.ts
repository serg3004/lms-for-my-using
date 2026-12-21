import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { learningHistorySchema } from '@lms/shared/longread-progress';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { ManagerTeamScope, isManagerTeamScoped, type TeamScopeActor } from '../manager-team-scope/public.js';
import { LongreadsService } from './longreads.service.js';
import type { SnapshotChapter } from './longread-publish-check.js';

type Actor = CourseScopedUser & TeamScopeActor;

const DAY = 86_400_000;
const LIMIT = 5000;
const periodDays = { week: 7, month: 30, quarter: 90 } as const;

export const overviewQuerySchema = z.object({
  period: z.enum(['week', 'month', 'quarter', 'custom']).default('month'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  longreadId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
}).strict();
type OverviewQuery = z.output<typeof overviewQuerySchema>;

/** The cards of a dashboard; the order of the list is the order on the page. */
const dashboardCardIds = ['kpi', 'stops', 'perDay', 'top', 'departments'] as const;
const cardsSchema = z.array(z.object({ id: z.enum(dashboardCardIds), size: z.enum(['s', 'm', 'l']), hidden: z.boolean() }).strict()).max(dashboardCardIds.length)
  .refine((cards) => new Set(cards.map((card) => card.id)).size === cards.length, 'Cards must not repeat');
export const createDashboardSchema = z.object({ name: z.string().trim().min(1).max(60) }).strict();
/** An empty name is the main dashboard before it is renamed: the page shows its own title. */
export const updateDashboardSchema = z.object({ name: z.string().trim().min(1).max(60).optional(), cards: cardsSchema.optional() }).strict();
const defaultCards = () => [
  { id: 'kpi', size: 'l', hidden: false }, { id: 'stops', size: 'm', hidden: false }, { id: 'perDay', size: 'm', hidden: false },
  { id: 'top', size: 'm', hidden: false }, { id: 'departments', size: 'm', hidden: false },
] as const;
const MAX_DASHBOARDS = 10;

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
};
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const dayKey = (date: Date) => date.toISOString().slice(0, 10);

type Row = { longreadId: string; userId: string; completed: boolean; percent: number; startedAt: Date; completedAt: Date | null; updatedAt: Date; chapters: Record<string, unknown> };

/**
 * Stage 27.16: the analytics page of the longread library (tab «Аналитика»): numbers for all longreads of the person or for one,
 * for a period and, if asked, for one employee. Numbers of a single longread stay on its own analytics page.
 * An administrator and a manager see every longread (a manager only the people of their team); an instructor only the longreads
 * they created or that are used in a course they teach.
 */
@Injectable()
export class LongreadOverviewService {
  private readonly teamScope = new ManagerTeamScope();

  constructor(private readonly prisma: PrismaService, private readonly policy: CourseAccessPolicy, private readonly longreads: LongreadsService) {}

  private range(query: OverviewQuery) {
    if (query.period === 'custom') {
      const to = query.to ? new Date(`${query.to}T23:59:59.999Z`) : new Date();
      const from = query.from ? new Date(`${query.from}T00:00:00.000Z`) : new Date(to.getTime() - 30 * DAY);
      if (from > to) throw new BadRequestException('The period is turned around');
      if (to.getTime() - from.getTime() > 366 * DAY) throw new BadRequestException('The period is longer than a year');
      return { from, to };
    }
    const to = new Date();
    return { from: new Date(to.getTime() - periodDays[query.period] * DAY), to };
  }

  private async visibleLongreads(actor: Actor) {
    const where: Prisma.LongreadWhereInput = { organizationId: actor.organizationId, deletedAt: null };
    if (this.policy.isInstructorScoped(actor)) {
      where.OR = [
        { createdBy: actor.id }, { coAuthorIds: { has: actor.id } },
        { placements: { some: { deletedAt: null, lesson: { deletedAt: null }, course: this.policy.courseWhere(actor) } } },
      ];
    }
    return this.prisma.longread.findMany({ where, orderBy: [{ title: 'asc' }, { id: 'asc' }], take: 500, select: { id: true, title: true } });
  }

  async overview(actor: Actor, query: OverviewQuery) {
    await this.longreads.ensureEnabled(actor.organizationId);
    const organizationId = actor.organizationId;
    const { from, to } = this.range(query);
    const all = await this.visibleLongreads(actor);
    if (query.longreadId && !all.some((item) => item.id === query.longreadId)) throw new NotFoundException('Longread not found');
    const chosen = query.longreadId ? all.filter((item) => item.id === query.longreadId) : all;
    const ids = chosen.map((item) => item.id);
    const teamUsers: Prisma.UserWhereInput = isManagerTeamScoped(actor) ? this.teamScope.user(actor) : {};
    const userWhere: Prisma.UserWhereInput = { deletedAt: null, ...teamUsers, ...(query.userId ? { id: query.userId } : {}) };

    const [placements, documents] = await Promise.all([
      ids.length ? this.prisma.longreadPlacement.findMany({ where: { longreadId: { in: ids }, organizationId, deletedAt: null, lesson: { deletedAt: null } }, select: { longreadId: true, lessonId: true } }) : [],
      ids.length ? this.prisma.longreadDocument.findMany({ where: { longreadId: { in: ids }, organizationId }, select: { longreadId: true, publishedRevision: { select: { snapshot: true } } } }) : [],
    ]);
    const lessonOwner = new Map(placements.map((place) => [place.lessonId, place.longreadId]));
    const period = { gte: from, lte: to };
    const [readings, progress] = await Promise.all([
      ids.length ? this.prisma.longreadReading.findMany({
        where: { longreadId: { in: ids }, organizationId, updatedAt: period, user: userWhere }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: LIMIT,
        select: { longreadId: true, userId: true, status: true, score: true, createdAt: true, updatedAt: true, completedAt: true, longreadReadingState: true },
      }) : [],
      lessonOwner.size ? this.prisma.progress.findMany({
        where: { organizationId, deletedAt: null, lessonId: { in: [...lessonOwner.keys()] }, updatedAt: period, user: userWhere }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: LIMIT,
        select: { lessonId: true, userId: true, status: true, score: true, createdAt: true, updatedAt: true, completedAt: true, longreadReadingState: true },
      }) : [],
    ]);
    const toRow = (longreadId: string, item: { userId: string; status: string; score: number | null; createdAt: Date; updatedAt: Date; completedAt: Date | null; longreadReadingState: unknown }): Row => {
      const state = (item.longreadReadingState ?? {}) as { version?: number; learning?: unknown };
      const parsed = learningHistorySchema.safeParse(state.learning);
      const completed = item.status === 'completed';
      return { longreadId, userId: item.userId, completed, percent: completed ? 100 : item.score ?? 0, startedAt: item.createdAt, completedAt: item.completedAt, updatedAt: item.updatedAt,
        chapters: parsed.success ? parsed.data[String(state.version)]?.chapters ?? {} : {} };
    };
    const rows: Row[] = [
      ...readings.map((item) => toRow(item.longreadId, item)),
      ...progress.flatMap((item) => { const owner = item.lessonId ? lessonOwner.get(item.lessonId) : undefined; return owner ? [toRow(owner, item)] : []; }),
    ];
    const readerIds = [...new Set(rows.map((row) => row.userId))];

    // Key numbers.
    const finished = rows.filter((row) => row.completed);
    const durations = finished.filter((row) => row.completedAt).map((row) => Math.max(0, Math.round((row.completedAt!.getTime() - row.startedAt.getTime()) / 1000)));
    const [answered, notes] = await Promise.all([
      readerIds.length && ids.length ? this.prisma.assessmentAttempt.findMany({
        where: { organizationId, deletedAt: null, status: 'completed', userId: { in: readerIds }, assessment: { longreadId: { in: ids }, deletedAt: null } }, select: { userId: true }, distinct: ['userId'], take: LIMIT,
      }) : [],
      readerIds.length ? this.prisma.longreadReaderMark.count({
        where: { organizationId, userId: { in: readerIds }, note: { not: null }, updatedAt: period, place: { in: [...ids, ...lessonOwner.keys()] } },
      }) : 0,
    ]);
    const kpi = {
      views: rows.length, readers: readerIds.length, finishedPercent: share(finished.length, rows.length),
      medianMinutes: durations.length ? Math.max(1, Math.round(median(durations)! / 60)) : null,
      answeredPercent: share(answered.length, readerIds.length), notes,
    };

    // Where readers stop: how many of the readers got to each chapter, by the title of the chapter.
    const titles = new Map<string, Map<string, string>>();
    for (const document of documents) {
      if (!document.longreadId) continue;
      const snapshot = (document.publishedRevision?.snapshot ?? []) as SnapshotChapter[];
      titles.set(document.longreadId, new Map<string, string>(snapshot.filter((chapter) => !chapter.hidden).map((chapter) => [chapter.anchor, chapter.title ?? ''])));
    }
    const reach = new Map<string, { title: string; readers: number; reached: number }>();
    for (const row of rows) {
      for (const [anchor, title] of titles.get(row.longreadId) ?? []) {
        const key = title.trim().toLowerCase();
        const entry = reach.get(key) ?? { title, readers: 0, reached: 0 };
        entry.readers += 1;
        if (row.chapters[anchor] || row.completed) entry.reached += 1;
        reach.set(key, entry);
      }
    }
    const stops = [...reach.values()].sort((a, b) => b.readers - a.readers || a.title.localeCompare(b.title)).slice(0, 8).map((entry) => ({ title: entry.title, percent: share(entry.reached, entry.readers), readers: entry.readers }));

    // Views by day (every day of the period, up to 90 shown, the last ones).
    const perDayMap = new Map<string, number>();
    for (const row of rows) perDayMap.set(dayKey(row.updatedAt), (perDayMap.get(dayKey(row.updatedAt)) ?? 0) + 1);
    const days: { day: string; views: number }[] = [];
    const spanDays = Math.min(90, Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY)));
    for (let step = spanDays - 1; step >= 0; step -= 1) { const day = dayKey(new Date(to.getTime() - step * DAY)); days.push({ day, views: perDayMap.get(day) ?? 0 }); }

    // Longreads and departments.
    const byLongread = new Map<string, Row[]>();
    for (const row of rows) byLongread.set(row.longreadId, [...(byLongread.get(row.longreadId) ?? []), row]);
    const top = chosen.map((item) => {
      const mine = byLongread.get(item.id) ?? [];
      return { id: item.id, title: item.title, readers: new Set(mine.map((row) => row.userId)).size, views: mine.length, finishedPercent: share(mine.filter((row) => row.completed).length, mine.length),
        averageProgress: mine.length ? Math.round(mine.reduce((sum, row) => sum + row.percent, 0) / mine.length) : 0 };
    }).filter((item) => item.views > 0).sort((a, b) => b.views - a.views || a.title.localeCompare(b.title)).slice(0, 8);

    const memberships = readerIds.length ? await this.prisma.departmentMembership.findMany({
      where: { organizationId, userId: { in: readerIds }, isPrimary: true, effectiveTo: null }, select: { userId: true, department: { select: { name: true } } },
    }) : [];
    const department = new Map(memberships.map((row) => [row.userId, row.department.name]));
    const groups = new Map<string, Row[]>();
    for (const row of rows) { const name = department.get(row.userId) ?? ''; groups.set(name, [...(groups.get(name) ?? []), row]); }
    const departments = [...groups.entries()].map(([name, mine]) => ({
      name: name || null, readers: new Set(mine.map((row) => row.userId)).size, finishedPercent: share(mine.filter((row) => row.completed).length, mine.length),
    })).sort((a, b) => b.readers - a.readers || (a.name ?? '').localeCompare(b.name ?? '')).slice(0, 8);

    // The people of the filter: those who read any of the longreads of the person, up to 200 (a team only for a manager).
    const people = ids.length ? await this.prisma.user.findMany({
      where: { organizationId, deletedAt: null, ...teamUsers, longreadReadings: { some: { longreadId: { in: all.map((item) => item.id) } } } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }], take: 200, select: { id: true, firstName: true, lastName: true, email: true },
    }) : [];

    return {
      period: { from: dayKey(from), to: dayKey(to) },
      longreads: all, employees: people.map((user) => ({ id: user.id, name: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email })),
      kpi, stops, perDay: days, top, departments,
    };
  }

  // ---- dashboards: «Основной», «Новый дашборд»… ----

  private shape(row: { id: string; name: string; cards: Prisma.JsonValue; position: number }) {
    return { id: row.id, name: row.name, cards: cardsSchema.catch([...defaultCards()]).parse(row.cards), position: row.position };
  }

  async listDashboards(actor: Actor) {
    const where = { organizationId: actor.organizationId, userId: actor.id };
    let rows = await this.prisma.longreadAnalyticsDashboard.findMany({ where, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], take: MAX_DASHBOARDS });
    if (!rows.length) {
      await this.prisma.longreadAnalyticsDashboard.create({ data: { ...where, name: '', cards: defaultCards() as unknown as Prisma.InputJsonValue, position: 0 } });
      rows = await this.prisma.longreadAnalyticsDashboard.findMany({ where, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], take: MAX_DASHBOARDS });
    }
    return { items: rows.map((row) => this.shape(row)) };
  }

  async createDashboard(actor: Actor, input: z.output<typeof createDashboardSchema>) {
    const where = { organizationId: actor.organizationId, userId: actor.id };
    const count = await this.prisma.longreadAnalyticsDashboard.count({ where });
    if (count >= MAX_DASHBOARDS) throw new BadRequestException('Too many dashboards');
    const last = await this.prisma.longreadAnalyticsDashboard.findFirst({ where, orderBy: { position: 'desc' }, select: { position: true } });
    const row = await this.prisma.longreadAnalyticsDashboard.create({ data: { ...where, name: input.name, cards: defaultCards() as unknown as Prisma.InputJsonValue, position: (last?.position ?? -1) + 1 } });
    return this.shape(row);
  }

  async updateDashboard(actor: Actor, id: string, input: z.output<typeof updateDashboardSchema>) {
    const own = await this.prisma.longreadAnalyticsDashboard.findFirst({ where: { id, organizationId: actor.organizationId, userId: actor.id }, select: { id: true } });
    if (!own) throw new NotFoundException('Dashboard not found');
    const row = await this.prisma.longreadAnalyticsDashboard.update({ where: { id }, data: { ...(input.name ? { name: input.name } : {}), ...(input.cards ? { cards: input.cards as unknown as Prisma.InputJsonValue } : {}) } });
    return this.shape(row);
  }

  async deleteDashboard(actor: Actor, id: string) {
    const where = { organizationId: actor.organizationId, userId: actor.id };
    const rows = await this.prisma.longreadAnalyticsDashboard.findMany({ where, select: { id: true }, take: MAX_DASHBOARDS + 1 });
    if (!rows.some((row) => row.id === id)) throw new NotFoundException('Dashboard not found');
    if (rows.length <= 1) throw new BadRequestException('The last dashboard cannot be deleted');
    await this.prisma.longreadAnalyticsDashboard.delete({ where: { id } });
    return { ok: true };
  }
}
