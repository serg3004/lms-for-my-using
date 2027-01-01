// Counting sessions and answers of several sheets into the figures of the "Analytics" tab. Pure.

type SnapshotLevel = { value: number; label: string; score: number; color?: string };
type SheetLevel = { level: number; label: string; points?: number; color?: string };
type SnapshotItem = { id: string; scale?: { id: string; name: string; levels: SnapshotLevel[] } | null };
export type Snapshot = { checklist?: { scoringMode?: string; scaleLevels?: SheetLevel[] | null; items?: SnapshotItem[] } } | null;

export type AnalyticsInstance = {
  checklistId: string;
  /** Session status, or null for a result the employee finished on their own (no session). */
  sessionStatus: 'scheduled' | 'in_progress' | 'paused' | 'completed' | 'cancelled' | null;
  scheduledAt: Date | null;
  instanceStatus: string;
  percentage: number;
  scored: boolean;
  /** PR 468: a pass through the public link or QR code (no account); counted in the totals and shown on its own line. */
  guest?: boolean;
  snapshot: Snapshot;
  results: ReadonlyArray<{ itemId: string; answerState: string; scaleLevel: number | null; checked: boolean; points: number }>;
};

export type ScaleBlock = {
  scaleKey: string;
  kind: 'yes_no' | 'sheet' | 'scale';
  name: string | null;
  levels: Array<{ value: number; label: string | null; labelKey: 'yes' | 'no' | null; color: string | null; count: number }>;
};

type Counters = {
  planned: number; completed: number; inProgress: number; notStarted: number; overdue: number; selfCompleted: number;
  scoredCount: number; scoreTotal: number; criteriaTotal: number; answered: number; skipped: number; zeroPoints: number;
  guestCompleted: number; guestScoredCount: number; guestScoreTotal: number;
  scales: Map<string, ScaleBlock>;
};
const emptyCounters = (): Counters => ({ planned: 0, completed: 0, inProgress: 0, notStarted: 0, overdue: 0, selfCompleted: 0, scoredCount: 0, scoreTotal: 0, criteriaTotal: 0, answered: 0, skipped: 0, zeroPoints: 0, guestCompleted: 0, guestScoredCount: 0, guestScoreTotal: 0, scales: new Map() });

function addLevel(counters: Counters, scaleKey: string, base: Omit<ScaleBlock, 'levels' | 'scaleKey'>, level: { value: number; label: string | null; labelKey: 'yes' | 'no' | null; color: string | null }) {
  const block = counters.scales.get(scaleKey) ?? { scaleKey, ...base, levels: [] };
  let entry = block.levels.find((candidate) => candidate.value === level.value && candidate.label === level.label);
  if (!entry) { entry = { ...level, count: 0 }; block.levels.push(entry); }
  entry.count += 1;
  counters.scales.set(scaleKey, block);
}

function countPlan(counters: Counters, instance: AnalyticsInstance, now: Date) {
  const { sessionStatus } = instance;
  if (sessionStatus === null) {
    counters.selfCompleted += 1;
    return;
  }
  counters.planned += 1;
  if (sessionStatus === 'completed') counters.completed += 1;
  else if (sessionStatus === 'scheduled') counters.notStarted += 1;
  else counters.inProgress += 1;
  if (sessionStatus !== 'completed' && instance.scheduledAt && instance.scheduledAt < now) counters.overdue += 1;
}

function countScore(counters: Counters, instance: AnalyticsInstance) {
  const { sessionStatus } = instance;
  const finished = sessionStatus === 'completed' || (sessionStatus === null && instance.instanceStatus === 'completed');
  if (!finished) return;
  if (instance.scored) { counters.scoredCount += 1; counters.scoreTotal += instance.percentage; }
  if (!instance.guest) return;
  counters.guestCompleted += 1;
  if (instance.scored) { counters.guestScoredCount += 1; counters.guestScoreTotal += instance.percentage; }
}

type Checklist = NonNullable<NonNullable<Snapshot>['checklist']>;
type Answer = AnalyticsInstance['results'][number];
type Where = { checklist: Checklist | undefined; checklistId: string };

function countScaleAnswer(counters: Counters, where: Where, scale: NonNullable<SnapshotItem['scale']>, result: Answer) {
  const level = scale.levels.find((candidate) => candidate.value === result.scaleLevel);
  if (!level) return;
  if (where.checklist?.scoringMode !== 'none' && level.score === 0) counters.zeroPoints += 1;
  addLevel(counters, `scale:${scale.id}`, { kind: 'scale', name: scale.name }, { value: level.value, label: level.label, labelKey: null, color: level.color ?? null });
}

function countSheetAnswer(counters: Counters, where: Where, result: Answer) {
  const level = (where.checklist?.scaleLevels ?? []).find((candidate) => candidate.level === result.scaleLevel);
  if (!level) return;
  if (level.points === 0) counters.zeroPoints += 1;
  addLevel(counters, `sheet:${where.checklistId}`, { kind: 'sheet', name: null }, { value: level.level, label: level.label, labelKey: null, color: level.color ?? null });
}

function countYesNoAnswer(counters: Counters, where: Where, result: Answer) {
  if (where.checklist?.scoringMode !== 'none' && result.points === 0) counters.zeroPoints += 1;
  addLevel(counters, 'yes_no', { kind: 'yes_no', name: null }, { value: result.checked ? 1 : 0, label: null, labelKey: result.checked ? 'yes' : 'no', color: null });
}

function countAnswer(counters: Counters, where: Where, item: SnapshotItem, result: Answer) {
  if (result.answerState === 'skipped') { counters.skipped += 1; return; }
  if (result.answerState !== 'answered') return;
  counters.answered += 1;
  if (item.scale) countScaleAnswer(counters, where, item.scale, result);
  else if (where.checklist?.scoringMode === 'scale') countSheetAnswer(counters, where, result);
  else countYesNoAnswer(counters, where, result);
}

function addInstance(counters: Counters, instance: AnalyticsInstance, now: Date) {
  countPlan(counters, instance, now);
  countScore(counters, instance);

  const checklist = instance.snapshot?.checklist;
  const items = checklist?.items ?? [];
  const byId = new Map(items.map((item) => [item.id, item]));
  counters.criteriaTotal += items.length;
  const resultById = new Map(instance.results.map((result) => [result.itemId, result]));
  const where = { checklist, checklistId: instance.checklistId };
  for (const [itemId, item] of byId) {
    const result = resultById.get(itemId);
    if (result) countAnswer(counters, where, item, result);
  }
}

function present(counters: Counters) {
  const rate = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
  return {
    plan: { planned: counters.planned, completed: counters.completed, inProgress: counters.inProgress, notStarted: counters.notStarted, overdue: counters.overdue, remaining: counters.planned - counters.completed },
    completionPercentage: rate(counters.completed, counters.planned),
    selfCompleted: counters.selfCompleted,
    // PR 468: the guests' own line; their passes are inside the totals above and never inside a department or a manager.
    guests: { completed: counters.guestCompleted, averagePercentage: counters.guestScoredCount ? Math.round(counters.guestScoreTotal / counters.guestScoredCount) : null },
    averagePercentage: counters.scoredCount ? Math.round(counters.scoreTotal / counters.scoredCount) : null,
    criteria: { total: counters.criteriaTotal, answered: counters.answered, skipped: counters.skipped, remaining: Math.max(0, counters.criteriaTotal - counters.answered - counters.skipped), zeroPoints: counters.zeroPoints },
    scales: [...counters.scales.values()].map((block) => ({ ...block, levels: [...block.levels].sort((a, b) => a.value - b.value) })),
  };
}

export type QueueRow = { checklistId: string; scheduledAt: Date | null; createdAt: Date };

/** Sessions not started yet and how long the oldest of them has been waiting. */
function queueOf(queue: readonly QueueRow[], now: Date) {
  const oldest = queue.reduce<Date | null>((min, row) => { const at = row.scheduledAt ?? row.createdAt; return !min || at < min ? at : min; }, null);
  return { notStarted: queue.length, oldestDays: oldest ? Math.max(0, Math.floor((now.getTime() - oldest.getTime()) / 86_400_000)) : null };
}

/** Pure aggregation: per sheet and in total. `queue` is every session not started yet, whatever its date. */
export function buildSheetAnalytics(
  sheets: ReadonlyArray<{ id: string; title: string }>,
  instances: readonly AnalyticsInstance[],
  queue: readonly QueueRow[],
  now: Date,
) {
  const total = emptyCounters();
  const rows = sheets.map((sheet) => {
    const counters = emptyCounters();
    for (const instance of instances) if (instance.checklistId === sheet.id && instance.sessionStatus !== 'cancelled') addInstance(counters, instance, now);
    return { checklistId: sheet.id, title: sheet.title, ...present(counters), queue: queueOf(queue.filter((row) => row.checklistId === sheet.id), now) };
  });
  for (const instance of instances) if (instance.sessionStatus !== 'cancelled') addInstance(total, instance, now);
  return {
    total: { ...present(total), queue: queueOf(queue, now) },
    sheets: rows,
  };
}
