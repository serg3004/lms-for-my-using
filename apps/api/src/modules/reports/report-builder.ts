/**
 * Stage 28.6: the report builder of the analytics page: what each set of data can be measured and grouped by, and the pure
 * counting over loaded records (the loading lives in `report-builder.service.ts`).
 */
type Measure = { kind: 'count' | 'share' | 'avg' | 'sum' | 'mean'; field?: string };

export const BUILDER_DATASETS = {
  assign: {
    dims: ['course', 'dep', 'group', 'role', 'status', 'month', 'user'],
    measures: { count: { kind: 'count' }, done: { kind: 'share', field: 'done' }, over: { kind: 'share', field: 'over' }, prog: { kind: 'avg', field: 'prog' }, score: { kind: 'avg', field: 'score' } },
  },
  results: {
    dims: ['test', 'course', 'dep', 'group', 'role', 'result', 'month', 'user'],
    measures: { count: { kind: 'count' }, score: { kind: 'avg', field: 'score' }, pass: { kind: 'share', field: 'pass' }, time: { kind: 'avg', field: 'time' } },
  },
  users: {
    dims: ['role', 'status', 'dep', 'group', 'month', 'pos'],
    measures: { count: { kind: 'count' }, act: { kind: 'share', field: 'act' } },
  },
  mats: {
    dims: ['kind', 'folder', 'status', 'month'],
    measures: { count: { kind: 'count' }, size: { kind: 'sum', field: 'size' }, uses: { kind: 'mean', field: 'uses' } },
  },
} satisfies Record<string, { dims: readonly string[]; measures: Record<string, Measure> }>;

export type BuilderDataset = keyof typeof BUILDER_DATASETS;

/** One thing counted: the words it can be grouped by and the numbers it can be measured by. */
export type BuilderRecord = { dims: Record<string, string>; values: Record<string, number | null> };

const HEAT_COLUMNS = 8;
const ITEM_LIMIT = 500;

/** The value of one measure over some records; `null` when there is nothing to average. */
function measure(rule: Measure, records: BuilderRecord[]): number | null {
  if (rule.kind === 'count') return records.length;
  const found = records.flatMap((record) => {
    const value = record.values[rule.field!];
    return value === null || value === undefined ? [] : [value];
  });
  const sum = found.reduce((total, value) => total + value, 0);
  if (rule.kind === 'sum') return Math.round(sum * 10) / 10;
  if (found.length === 0) return null;
  if (rule.kind === 'share') return Math.round((sum / found.length) * 100);
  return rule.kind === 'mean' ? Math.round((sum / found.length) * 10) / 10 : Math.round(sum / found.length);
}

function groupBy(records: BuilderRecord[], dim: string): Map<string, BuilderRecord[]> {
  const groups = new Map<string, BuilderRecord[]>();
  for (const record of records) {
    const key = record.dims[dim] ?? '—';
    const list = groups.get(key);
    if (list) list.push(record);
    else groups.set(key, [record]);
  }
  return groups;
}

type BuildInput = { ds: BuilderDataset; measure: string; dim: string; dim2: string; filterDim: string; filterValue: string };

/** The records that pass «Показать только» and the values that filter offers. */
function filterRecords(records: BuilderRecord[], input: Pick<BuildInput, 'filterDim' | 'filterValue'>) {
  if (!input.filterDim) return { kept: records, values: [] as string[] };
  const values = [...groupBy(records, input.filterDim).keys()].sort((a, b) => a.localeCompare(b, 'ru')).slice(0, ITEM_LIMIT);
  return { kept: input.filterValue ? records.filter((record) => record.dims[input.filterDim] === input.filterValue) : records, values };
}

/** Items by the chosen grouping and, with a second one, the table of their crossing. */
export function buildReport(records: BuilderRecord[], input: BuildInput) {
  const measures: Record<string, Measure> = BUILDER_DATASETS[input.ds].measures;
  const rule = measures[input.measure]!;
  const { kept, values } = filterRecords(records, input);
  const groups = [...groupBy(kept, input.dim)];
  const items = groups.map(([key, list]) => ({ key, value: measure(rule, list) ?? 0, count: list.length })).slice(0, ITEM_LIMIT);
  let heat: { cols: string[]; rows: Array<{ key: string; cells: Array<number | null> }> } | null = null;
  if (input.dim2) {
    const cols = [...groupBy(kept, input.dim2)].sort((a, b) => b[1].length - a[1].length).slice(0, HEAT_COLUMNS).map(([key]) => key);
    heat = {
      cols,
      rows: groups.slice(0, ITEM_LIMIT).map(([key, list]) => {
        const split = groupBy(list, input.dim2);
        return { key, cells: cols.map((col) => (split.has(col) ? measure(rule, split.get(col)!) : null)) };
      }),
    };
  }
  return { records: kept.length, total: measure(rule, kept) ?? 0, items, heat, filterValues: values };
}
