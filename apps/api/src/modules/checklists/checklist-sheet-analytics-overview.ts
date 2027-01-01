import type { analyticsFieldPresentation } from '../user-fields/public.js';

import type { PrismaService } from '../../database/prisma.service.js';
import { buildAnalyticsSummary } from './checklist-analytics-summary.js';
import { GUEST_USER_EMAIL } from './checklist-public-access.js';
import { MAX_INSTANCES, type AnalyticsScope } from './checklist-sheet-analytics-scope.js';
import { buildSheetAnalytics, type AnalyticsInstance, type Snapshot } from './checklist-sheet-analytics-totals.js';
import type { ChecklistSheetAnalyticsQuery } from './checklists.schemas.js';

// The whole dashboard of the "Analytics" tab: totals, rows per sheet, the summary blocks and the split by a user field.

type Sheet = AnalyticsScope['sheets'][number];
type Presentation = Awaited<ReturnType<typeof analyticsFieldPresentation>>;

/** Sessions planned in the period and the results employees finished on their own in it. */
async function readPeriod(prisma: PrismaService, organizationId: string, { sheetIds, employeeFilter }: AnalyticsScope, period: { from: Date; to: Date }) {
  const instanceSelect = {
    checklistId: true, userId: true, status: true, percentage: true, scored: true, templateSnapshot: true, completedAt: true,
    user: { select: { email: true, firstName: true, lastName: true, departmentMemberships: { where: { organizationId, isPrimary: true, effectiveTo: null }, take: 1, select: { department: { select: { id: true, name: true } } } } } },
    results: { select: { itemId: true, answerState: true, scaleLevel: true, checked: true, points: true } },
  } as const;
  const [sessions, selfDone] = await Promise.all([
    prisma.checklistSession.findMany({
      where: { organizationId, deletedAt: null, scheduledAt: { gte: period.from, lte: period.to }, instance: { deletedAt: null, checklistId: { in: sheetIds }, user: employeeFilter } },
      select: { status: true, scheduledAt: true, instance: { select: instanceSelect } }, orderBy: { scheduledAt: 'desc' }, take: MAX_INSTANCES,
    }),
    prisma.checklistInstance.findMany({
      where: { organizationId, deletedAt: null, session: { is: null }, status: 'completed', completedAt: { gte: period.from, lte: period.to }, checklistId: { in: sheetIds }, user: employeeFilter },
      select: instanceSelect, orderBy: { completedAt: 'desc' }, take: MAX_INSTANCES,
    }),
  ]);
  return { sessions, selfDone };
}

type Read = Awaited<ReturnType<typeof readPeriod>>;

function toInstance(instance: Read['selfDone'][number], sessionStatus: AnalyticsInstance['sessionStatus'], scheduledAt: Date | null) {
  const department = instance.user?.departmentMemberships[0]?.department;
  return {
    checklistId: instance.checklistId, userId: instance.userId, sessionStatus, scheduledAt, instanceStatus: instance.status, percentage: instance.percentage, scored: instance.scored,
    at: scheduledAt ?? instance.completedAt, completedAt: instance.completedAt,
    userName: `${instance.user?.lastName ?? ''} ${instance.user?.firstName ?? ''}`.trim(),
    departmentId: department?.id ?? null, departmentName: department?.name ?? null,
    guest: instance.user?.email === GUEST_USER_EMAIL,
    snapshot: (instance.templateSnapshot ?? null) as Snapshot, results: instance.results,
  };
}

const toInstances = (read: Read) => [
  ...read.sessions.map((session) => toInstance(session.instance, session.status, session.scheduledAt)),
  ...read.selfDone.map((instance) => toInstance(instance, null, null)),
];

type Instance = ReturnType<typeof toInstance>;

async function readQueue(prisma: PrismaService, organizationId: string, { sheetIds, employeeFilter }: AnalyticsScope) {
  const waiting = await prisma.checklistSession.findMany({
    where: { organizationId, deletedAt: null, status: 'scheduled', instance: { deletedAt: null, checklistId: { in: sheetIds }, user: employeeFilter } },
    select: { scheduledAt: true, createdAt: true, instance: { select: { checklistId: true, userId: true } } }, take: MAX_INSTANCES,
  });
  return waiting.map((row) => ({ checklistId: row.instance.checklistId, userId: row.instance.userId, scheduledAt: row.scheduledAt, createdAt: row.createdAt }));
}

type Queued = Awaited<ReturnType<typeof readQueue>>[number];

/** PR 520: the same period just before this one, for the "change against the previous period" of the key figures. */
async function previousFigures(prisma: PrismaService, organizationId: string, scope: AnalyticsScope, now: Date) {
  const { from, to } = scope;
  const length = to.getTime() - from.getTime();
  if (length <= 0) return null;
  const read = await readPeriod(prisma, organizationId, scope, { from: new Date(from.getTime() - length), to: new Date(from.getTime() - 1) });
  const total = buildSheetAnalytics(scope.sheets, toInstances(read), [], now).total;
  return { completed: total.plan.completed, completionPercentage: total.completionPercentage, averagePercentage: total.averagePercentage, overdue: total.plan.overdue };
}

/** The sheet rows split by the value of one user field, each value counted on its own. */
async function rowsByField(presentation: Presentation, sheets: Sheet[], data: { instances: Instance[]; queue: Queued[] }, now: Date) {
  const sheetById = new Map(sheets.map((sheet) => [sheet.id, sheet]));
  const values = await presentation.values([...new Set([...data.instances, ...data.queue].map((row) => row.userId))]);
  const groups = new Map<string | null, { label: string; instances: Instance[]; queue: Queued[]; sheets: Set<string> }>();
  const groupOf = (row: { userId: string; checklistId: string }) => {
    const value = values.get(row.userId);
    const key = value?.key ?? null;
    let group = groups.get(key);
    if (!group) {
      group = { label: value?.label ?? '', instances: [], queue: [], sheets: new Set() };
      groups.set(key, group);
    }
    group.sheets.add(row.checklistId);
    return group;
  };
  for (const row of data.instances) groupOf(row).instances.push(row);
  for (const row of data.queue) groupOf(row).queue.push(row);
  return [...groups].flatMap(([groupKey, group]) =>
    buildSheetAnalytics([...group.sheets].map((id) => sheetById.get(id)!), group.instances, group.queue, now).sheets
      .map((row) => ({ ...row, fieldLabel: group.label, groupKey })),
  );
}

function emptyOverview(query: ChecklistSheetAnalyticsQuery, now: Date) {
  const summary = { trend: [], departments: [], weak: [], results: { good: 0, mid: 0, bad: 0 }, heat: Array.from({ length: 7 }, () => Array.from({ length: 12 }, () => 0)), people: [], previous: null };
  return { ...buildSheetAnalytics([], [], [], now), summary, period: { from: query.from, to: query.to }, truncated: false };
}

export async function readOverview(
  prisma: PrismaService,
  organizationId: string,
  request: { scope: AnalyticsScope; query: ChecklistSheetAnalyticsQuery; presentation: Presentation | undefined },
  now: Date,
) {
  const { scope, query, presentation } = request;
  if (scope.sheetIds.length === 0) return emptyOverview(query, now);
  const [read, queue] = await Promise.all([
    readPeriod(prisma, organizationId, scope, { from: scope.from, to: scope.to }),
    readQueue(prisma, organizationId, scope),
  ]);
  const instances = toInstances(read);
  const previous = await previousFigures(prisma, organizationId, scope, now);
  const result = { ...buildSheetAnalytics(scope.sheets, instances, queue, now), summary: { ...buildAnalyticsSummary(instances, { tzOffsetMinutes: query.tzOffset }), previous } };
  const period = { from: query.from, to: query.to };
  const truncated = read.sessions.length >= MAX_INSTANCES || read.selfDone.length >= MAX_INSTANCES;
  if (!presentation) return { ...result, period, truncated };
  const groupedRows = await rowsByField(presentation, scope.sheets, { instances, queue }, now);
  return {
    ...result, sheets: groupedRows.slice(0, MAX_INSTANCES), fieldColumn: presentation.label,
    period,
    truncated: truncated || queue.length >= MAX_INSTANCES || groupedRows.length > MAX_INSTANCES,
  };
}
