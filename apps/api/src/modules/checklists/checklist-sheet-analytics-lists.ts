import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import { HEAT_BUCKET_HOURS, resultBand } from './checklist-analytics-summary.js';
import { MAX_INSTANCES, type AnalyticsScope } from './checklist-sheet-analytics-scope.js';
import type { ChecklistAnalyticsSliceQuery, ChecklistSheetAnalyticsQuery } from './checklists.schemas.js';

// The finished results listed on the dashboard: behind one slice of a chart, and on the map.

const SLICE_PAGE = 100;
const MAP_POINTS = 1000;

const personName = (person: { firstName: string; lastName: string } | null | undefined) => `${person?.lastName ?? ''} ${person?.firstName ?? ''}`.trim();

async function readFinished(prisma: PrismaService, organizationId: string, { sheetIds, from, to, employeeFilter }: AnalyticsScope) {
  const instanceSelect = {
    id: true, checklistId: true, status: true, percentage: true, scored: true, completedAt: true,
    user: { select: { firstName: true, lastName: true, departmentMemberships: { where: { organizationId, isPrimary: true, effectiveTo: null }, take: 1, select: { department: { select: { name: true } } } } } },
  } as const;
  const [sessions, selfDone] = await Promise.all([
    prisma.checklistSession.findMany({
      where: { organizationId, deletedAt: null, status: 'completed', scheduledAt: { gte: from, lte: to }, instance: { deletedAt: null, checklistId: { in: sheetIds }, user: employeeFilter } },
      select: { id: true, scheduledAt: true, instance: { select: instanceSelect } }, orderBy: { scheduledAt: 'desc' }, take: MAX_INSTANCES,
    }),
    prisma.checklistInstance.findMany({
      where: { organizationId, deletedAt: null, session: { is: null }, status: 'completed', completedAt: { gte: from, lte: to }, checklistId: { in: sheetIds }, user: employeeFilter },
      select: instanceSelect, orderBy: { completedAt: 'desc' }, take: MAX_INSTANCES,
    }),
  ]);
  return { sessions, selfDone };
}

/** Whether a result finished at `at` belongs to the picked slice: a result band, or a weekday and block in the viewer's time. */
function inSlice(query: ChecklistAnalyticsSliceQuery, band: ReturnType<typeof resultBand> | null, at: Date) {
  if (query.result !== undefined) return band === query.result;
  const local = new Date(at.getTime() + (query.tzOffset ?? 0) * 60_000);
  return (local.getUTCDay() + 6) % 7 === query.weekday && Math.floor(local.getUTCHours() / HEAT_BUCKET_HOURS) === query.block;
}

/**
 * PR 520: the finished results behind one slice of the dashboard: a result band of the pie, or a weekday and two-hour block of the heat map
 * (in the viewer's time). Same sheets, period and employee scope as the overview; newest first, up to 100 rows.
 */
export async function readSlice(prisma: PrismaService, organizationId: string, scope: AnalyticsScope, query: ChecklistAnalyticsSliceQuery) {
  if (scope.sheets.length === 0) return { total: 0, items: [] as never[], truncated: false, period: { from: query.from, to: query.to } };
  const { sessions, selfDone } = await readFinished(prisma, organizationId, scope);
  const rows = [
    ...sessions.map((session) => ({ sessionId: session.id as string | null, instance: session.instance, at: session.instance.completedAt ?? session.scheduledAt })),
    ...selfDone.map((instance) => ({ sessionId: null as string | null, instance, at: instance.completedAt })),
  ].flatMap((row) => {
    if (!row.at) return [];
    const band = row.instance.scored ? resultBand(row.instance.percentage) : null;
    return inSlice(query, band, row.at) ? [{ ...row, at: row.at, band }] : [];
  }).sort((a, b) => b.at.getTime() - a.at.getTime());
  return {
    total: rows.length,
    items: rows.slice(0, SLICE_PAGE).map((row) => ({
      sessionId: row.sessionId, checklistId: row.instance.checklistId, checklistTitle: scope.titles.get(row.instance.checklistId) ?? '',
      employee: personName(row.instance.user),
      department: row.instance.user?.departmentMemberships[0]?.department.name ?? null,
      percentage: row.instance.scored ? row.instance.percentage : null, band: row.band, at: row.at.toISOString(),
    })),
    truncated: sessions.length >= MAX_INSTANCES || selfDone.length >= MAX_INSTANCES,
    period: { from: query.from, to: query.to },
  };
}

const readPlaceSessions = (prisma: PrismaService, organizationId: string, { sheetIds, from, to, employeeFilter }: AnalyticsScope) => prisma.checklistSession.findMany({
  where: { organizationId, deletedAt: null, status: 'completed', scheduledAt: { gte: from, lte: to }, instance: { deletedAt: null, checklistId: { in: sheetIds }, user: employeeFilter } },
  select: {
    id: true, scheduledAt: true,
    locationCaptures: { where: { status: 'captured', latitude: { not: null }, longitude: { not: null } }, select: { capturePoint: true, latitude: true, longitude: true, accuracyMeters: true } },
    instance: { select: { checklistId: true, percentage: true, scored: true, completedAt: true, user: { select: { firstName: true, lastName: true } } } },
  },
  orderBy: { scheduledAt: 'desc' }, take: MAX_INSTANCES,
});

type PlaceSession = Prisma.PromiseReturnType<typeof readPlaceSessions>[number];

/** The mark of one finished check on the map; none when it has no usable point. The end point wins over the start point. */
function placeOf(session: PlaceSession, titles: Map<string, string>) {
  const point = session.locationCaptures.find((capture) => capture.capturePoint === 'end') ?? session.locationCaptures[0];
  const at = session.instance.completedAt ?? session.scheduledAt;
  if (!point || point.latitude === null || point.longitude === null || !at) return [];
  return [{
    sessionId: session.id, checklistId: session.instance.checklistId, checklistTitle: titles.get(session.instance.checklistId) ?? '',
    employee: personName(session.instance.user),
    percentage: session.instance.scored ? session.instance.percentage : null,
    band: session.instance.scored ? resultBand(session.instance.percentage) : null,
    at: at.toISOString(), latitude: point.latitude, longitude: point.longitude,
    accuracyMeters: point.accuracyMeters === null ? null : Math.round(point.accuracyMeters),
    point: point.capturePoint,
  }];
}

/**
 * PR 521: the finished checks that have a place (geolocation is taken at the start and the end of a session only, and only where the
 * sheet's policy asks for it and the person allowed it). Same sheets, period and employee scope as the overview; `withoutPlace` counts
 * the finished checks in the same scope that have no usable point, so the page can say so.
 */
export async function readPlaces(prisma: PrismaService, organizationId: string, scope: AnalyticsScope, query: ChecklistSheetAnalyticsQuery) {
  const period = { from: query.from, to: query.to };
  if (scope.sheets.length === 0) return { total: 0, withoutPlace: 0, items: [] as never[], truncated: false, period };
  const sessions = await readPlaceSessions(prisma, organizationId, scope);
  const rows = sessions.flatMap((session) => placeOf(session, scope.titles));
  return {
    total: rows.length, withoutPlace: sessions.length - rows.length,
    items: rows.slice(0, MAP_POINTS), truncated: rows.length > MAP_POINTS || sessions.length >= MAX_INSTANCES, period,
  };
}
