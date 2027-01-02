import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { ManagerTeamScope, isManagerTeamScoped, type TeamScopeActor } from '../manager-team-scope/public.js';
import { LongreadsService } from './longreads.service.js';
import {
  chapterStops,
  dayKey,
  departmentStats,
  keyNumbers,
  readingRows,
  topLongreads,
  viewsPerDay,
  type OverviewDocument,
  type ReadingRecord,
} from './longread-overview-numbers.js';

type Actor = CourseScopedUser & TeamScopeActor;
type ReadingScope = { organizationId: string; ids: string[]; lessonOwner: Map<string, string>; period: { gte: Date; lte: Date } };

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
    const period = { gte: from, lte: to };

    const { lessonOwner, documents } = await this.places(organizationId, ids);
    const rows = await this.readingRows({ organizationId, ids, lessonOwner, period, userWhere });
    const readerIds = [...new Set(rows.map((row) => row.userId))];
    const marks = await this.answersAndNotes({ organizationId, ids, lessonOwner, period, readerIds });
    const kpi = keyNumbers(rows, marks.answered, marks.notes);
    const stops = chapterStops(rows, documents);
    const perDay = viewsPerDay(rows, from, to);
    const top = topLongreads(chosen, rows);
    const departments = departmentStats(rows, await this.departmentNames(organizationId, readerIds));
    const employees = await this.employees(organizationId, ids.length ? all : [], teamUsers);

    return { period: { from: dayKey(from), to: dayKey(to) }, longreads: all, employees, kpi, stops, perDay, top, departments };
  }

  /** The lessons the chosen longreads are placed in, and their published chapters. */
  private async places(organizationId: string, ids: string[]) {
    const [placements, documents] = await Promise.all([
      ids.length ? this.prisma.longreadPlacement.findMany({ where: { longreadId: { in: ids }, organizationId, deletedAt: null, lesson: { deletedAt: null } }, select: { longreadId: true, lessonId: true } }) : [],
      ids.length ? this.prisma.longreadDocument.findMany({ where: { longreadId: { in: ids }, organizationId }, select: { longreadId: true, publishedRevision: { select: { snapshot: true } } } }) : [],
    ]);
    return { lessonOwner: new Map(placements.map((place) => [place.lessonId, place.longreadId])), documents: documents as OverviewDocument[] };
  }

  /** Readings of the longreads themselves and of the lessons they stand in. */
  private async readingRows({ organizationId, ids, lessonOwner, period, userWhere }: ReadingScope & { userWhere: Prisma.UserWhereInput }) {
    const select = { userId: true, status: true, score: true, createdAt: true, updatedAt: true, completedAt: true, longreadReadingState: true } as const;
    const [readings, progress] = await Promise.all([
      ids.length ? this.prisma.longreadReading.findMany({
        where: { longreadId: { in: ids }, organizationId, updatedAt: period, user: userWhere }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: LIMIT,
        select: { longreadId: true, ...select },
      }) : [],
      lessonOwner.size ? this.prisma.progress.findMany({
        where: { organizationId, deletedAt: null, lessonId: { in: [...lessonOwner.keys()] }, updatedAt: period, user: userWhere }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: LIMIT,
        select: { lessonId: true, ...select },
      }) : [],
    ]);
    return readingRows(readings as Array<ReadingRecord & { longreadId: string }>, progress as Array<ReadingRecord & { lessonId: string | null }>, lessonOwner);
  }

  /** Who of the readers answered a question of these longreads, and how many notes the readers made. */
  private async answersAndNotes({ organizationId, ids, lessonOwner, period, readerIds }: ReadingScope & { readerIds: string[] }) {
    const [answered, notes] = await Promise.all([
      readerIds.length && ids.length ? this.prisma.assessmentAttempt.findMany({
        where: { organizationId, deletedAt: null, status: 'completed', userId: { in: readerIds }, assessment: { longreadId: { in: ids }, deletedAt: null } }, select: { userId: true }, distinct: ['userId'], take: LIMIT,
      }) : [],
      readerIds.length ? this.prisma.longreadReaderMark.count({
        where: { organizationId, userId: { in: readerIds }, note: { not: null }, updatedAt: period, place: { in: [...ids, ...lessonOwner.keys()] } },
      }) : 0,
    ]);
    return { answered: answered.length, notes };
  }

  private async departmentNames(organizationId: string, readerIds: string[]) {
    const memberships = readerIds.length ? await this.prisma.departmentMembership.findMany({
      where: { organizationId, userId: { in: readerIds }, isPrimary: true, effectiveTo: null }, select: { userId: true, department: { select: { name: true } } },
    }) : [];
    return new Map(memberships.map((row) => [row.userId, row.department.name]));
  }

  /** The people of the filter: those who read any of the longreads of the person, up to 200 (a team only for a manager). */
  private async employees(organizationId: string, all: Array<{ id: string }>, teamUsers: Prisma.UserWhereInput) {
    const people = all.length ? await this.prisma.user.findMany({
      where: { organizationId, deletedAt: null, ...teamUsers, longreadReadings: { some: { longreadId: { in: all.map((item) => item.id) } } } },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }], take: 200, select: { id: true, firstName: true, lastName: true, email: true },
    }) : [];
    return people.map((user) => ({ id: user.id, name: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email }));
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
