import type { BuilderChart, BuilderConfig, BuilderResult } from '../../shared/api/analytics.js';

/** Stage 28.6: the choices of the report builder (the server accepts exactly these) and how its answer is shown. */
type Unit = 'pcs' | 'people' | 'percent' | 'min' | 'mb' | '';

export const DATASETS: Record<BuilderConfig['ds'], { dims: string[]; measures: Record<string, Unit> }> = {
  assign: { dims: ['course', 'dep', 'group', 'role', 'status', 'month', 'user'], measures: { count: 'pcs', done: 'percent', over: 'percent', prog: 'percent', score: 'percent' } },
  results: { dims: ['test', 'course', 'dep', 'group', 'role', 'result', 'month', 'user'], measures: { count: 'pcs', score: 'percent', pass: 'percent', time: 'min' } },
  users: { dims: ['role', 'status', 'dep', 'group', 'month', 'pos'], measures: { count: 'people', act: 'percent' } },
  mats: { dims: ['kind', 'folder', 'status', 'month'], measures: { count: 'pcs', size: 'mb', uses: '' } },
};

export const CHARTS: BuilderChart[] = ['hbar', 'bar', 'line', 'donut', 'table', 'heat'];

export const DEFAULT_BUILDER: BuilderConfig = { ds: 'assign', measure: 'done', dim: 'dep', dim2: '', period: '0', filterDim: '', filterValue: '', chart: 'hbar', top: '10', sort: 'desc' };

type Preset = { key: string; ds: BuilderConfig['ds']; measure: string; dim: string; dim2: string; chart: BuilderChart };

export const PRESETS: Preset[] = [
  { key: 'doneByDep', ds: 'assign', measure: 'done', dim: 'dep', dim2: '', chart: 'hbar' },
  { key: 'overByCourse', ds: 'assign', measure: 'over', dim: 'course', dim2: '', chart: 'hbar' },
  { key: 'scoreByTest', ds: 'results', measure: 'score', dim: 'test', dim2: '', chart: 'bar' },
  { key: 'passByMonth', ds: 'results', measure: 'pass', dim: 'month', dim2: '', chart: 'line' },
  { key: 'depByCourse', ds: 'assign', measure: 'done', dim: 'dep', dim2: 'course', chart: 'heat' },
  { key: 'roles', ds: 'users', measure: 'count', dim: 'role', dim2: '', chart: 'donut' },
  { key: 'materials', ds: 'mats', measure: 'count', dim: 'kind', dim2: '', chart: 'donut' },
];

export const fromPreset = (preset: Preset): BuilderConfig => ({
  ...DEFAULT_BUILDER, ds: preset.ds, measure: preset.measure, dim: preset.dim, dim2: preset.dim2, chart: preset.chart,
  top: preset.chart === 'line' || preset.dim === 'month' ? '0' : '10',
});

/** Keeps the choices possible for the chosen data: a measure and a grouping it has, a second grouping for the heat map. */
export function normalize(config: BuilderConfig): BuilderConfig {
  const set = DATASETS[config.ds];
  const measure = config.measure in set.measures ? config.measure : Object.keys(set.measures)[0]!;
  const dim = set.dims.includes(config.dim) ? config.dim : set.dims[0]!;
  let dim2 = set.dims.includes(config.dim2) && config.dim2 !== dim ? config.dim2 : '';
  if (config.chart === 'heat' && !dim2) dim2 = set.dims.find((item) => item !== dim) ?? '';
  const filterDim = set.dims.includes(config.filterDim) ? config.filterDim : '';
  return { ...config, measure, dim, dim2, filterDim, filterValue: filterDim ? config.filterValue : '' };
}

export type ShownItem = { key: string; label: string; value: number; count: number };

export function monthLabel(key: string, language: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(language, { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(year!, month! - 1, 1)));
}

/** The items in the order and number the screen shows: time goes in time order and is never cut. */
export function shownItems(result: BuilderResult, config: BuilderConfig, language: string): ShownItem[] {
  const byTime = config.dim === 'month' || config.chart === 'line';
  const items = result.items.map((item) => ({ ...item, label: config.dim === 'month' ? monthLabel(item.key, language) : item.key }));
  items.sort((a, b) => {
    if (byTime) return a.key.localeCompare(b.key);
    if (config.sort === 'name') return a.label.localeCompare(b.label, language);
    return config.sort === 'asc' ? a.value - b.value : b.value - a.value;
  });
  const top = Number(config.top);
  return top > 0 && !byTime && config.chart !== 'heat' ? items.slice(0, top) : items;
}
