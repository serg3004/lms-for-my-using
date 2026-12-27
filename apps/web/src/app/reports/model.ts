import type { Frequency, ProgressDimension, ReportConfig, ReportFormat, ReportPeriod } from '../../shared/api/reportLibrary.js';

/** A copy of a config without the given keys. */
function omit(config: ReportConfig, keys: readonly (keyof ReportConfig)[]): ReportConfig {
  const copy = { ...config };
  for (const key of keys) delete copy[key];
  return copy;
}

export const PERIODS: readonly ReportPeriod[] = ['all', '7', '30', '90', '365', 'custom'];

export const DEFAULT_PROGRESS_CONFIG: ReportConfig = { period: '90', dimension: 'users' };

/** A custom period is valid only when both days are chosen and the start is not after the end. */
export function periodProblem(config: Pick<ReportConfig, 'period' | 'from' | 'to'>): 'incomplete' | 'order' | null {
  if (config.period !== 'custom') return null;
  if (!config.from || !config.to) return 'incomplete';
  return config.from > config.to ? 'order' : null;
}

/** Switching a preset drops the custom days so they do not travel into a saved report by accident. */
export function withPeriod(config: ReportConfig, period: ReportPeriod): ReportConfig {
  return period === 'custom' ? { ...config, period } : { ...omit(config, ['from', 'to']), period };
}

export function withDimension(config: ReportConfig, dimension: ProgressDimension): ReportConfig {
  // A slice has its own columns and sorting; the filters stay.
  return { ...omit(config, ['columns', 'sort', 'direction']), dimension };
}

export type FilterKey = 'departmentId' | 'groupId' | 'courseId' | 'role' | 'state';
export const FILTER_KEYS: readonly FilterKey[] = ['departmentId', 'groupId', 'courseId', 'role', 'state'];

/** The filters of a config that have a value, in the order the chips are shown. */
export function activeFilters(config: ReportConfig): FilterKey[] {
  return [
    ...(config.departmentId ? ['departmentId' as const] : []),
    ...(config.groupId ? ['groupId' as const] : []),
    ...(config.courseIds?.length ? ['courseId' as const] : []),
    ...(config.role ? ['role' as const] : []),
    ...(config.state ? ['state' as const] : []),
  ];
}

export function setFilter(config: ReportConfig, key: FilterKey, value: string): ReportConfig {
  if (key === 'courseId') return { ...config, courseIds: value ? [value] : undefined };
  return { ...config, [key]: value || undefined };
}

export function clearFilters(config: ReportConfig): ReportConfig {
  return omit(config, ['departmentId', 'groupId', 'managerId', 'courseIds', 'role', 'state', 'search']);
}

export function filterValue(config: ReportConfig, key: FilterKey): string {
  return key === 'courseId' ? (config.courseIds?.[0] ?? '') : (config[key] ?? '');
}

export const FREQUENCIES: readonly Frequency[] = ['daily', 'weekly', 'monthly'];

export const FORMAT_LABELS: Record<ReportFormat, string> = { csv: 'CSV', xlsx: 'Excel', pdf: 'PDF' };
export const REPORT_FORMATS = Object.keys(FORMAT_LABELS) as ReportFormat[];

/** Percent of `part` in `whole` rounded to a whole number; 0 for an empty whole. */
export function share(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.round((part / whole) * 100);
}
