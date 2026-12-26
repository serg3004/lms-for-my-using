import { apiRequest } from '../apiClient.js';

/** Stage 27.12: client of the analysis of progress, the analytics overview and the report library (API: `/reports/...`). */

export const PROGRESS_DIMENSIONS = ['users', 'departments', 'groups', 'courses', 'tests'] as const;
export type ProgressDimension = (typeof PROGRESS_DIMENSIONS)[number];
export const PROGRESS_STATES = ['passed', 'failed', 'inProgress', 'notStarted', 'overdue'] as const;
type ProgressState = (typeof PROGRESS_STATES)[number];
export type ReportPeriod = 'all' | '7' | '30' | '90' | '365' | 'week' | 'pweek' | 'month' | 'pmonth' | 'year' | 'custom';
export type ReportFormat = 'csv' | 'xlsx' | 'pdf';
export type SortKey = 'name' | 'assigned' | 'passed' | 'failed' | 'inProgress' | 'notStarted' | 'overdue' | 'percent' | 'avgScore';

/** What a view of the analysis, a saved report and a timetable remember. */
export type ReportConfig = {
  period: ReportPeriod;
  from?: string;
  to?: string;
  dimension?: ProgressDimension;
  departmentId?: string;
  groupId?: string;
  managerId?: string;
  courseIds?: string[];
  role?: string;
  state?: ProgressState;
  search?: string;
  sort?: SortKey;
  direction?: 'asc' | 'desc';
  format?: ReportFormat;
  columns?: string[];
};

type ProgressCounts = { assigned: number; passed: number; failed: number; inProgress: number; notStarted: number; overdue: number; percent: number; avgScore: number | null };
export type ProgressRow = ProgressCounts & { id: string; name: string; department?: string; position?: string; group?: string };
type ProgressColumn = { key: string; label: string; defaultOn: boolean };
type Option = { id: string; name: string };
export type ProgressResponse = {
  dimension: ProgressDimension;
  truncated: boolean;
  kpi: ProgressCounts;
  total: number;
  page: number;
  pageSize: number;
  columns: ProgressColumn[];
  rows: ProgressRow[];
  filterOptions: { departments: Option[]; groups: Option[]; managers: Option[] };
  courseOptions: Array<{ id: string; title: string }>;
};

export type TemplateInfo = { id: string; area: string; areaLabel: string; title: string; description: string; columns: ProgressColumn[] };
export type ReportTable = { title: string; head: string[]; rows: Array<Array<string | number>>; truncated: boolean };
export type ReportFile = { filename: string; sheetName: string; rows: Array<Array<string | number>>; csv: string; rowCount: number; pdf?: string };
export type SavedReport = { id: string; name: string; kind: string; config: ReportConfig; updatedAt: string };
export type Frequency = 'daily' | 'weekly' | 'monthly';
export type ReportScheduleItem = {
  id: string; name: string; kind: string; config: ReportConfig; frequency: Frequency; format: ReportFormat; enabled: boolean;
  nextRunAt: string; lastRunAt: string | null; recipients: Array<{ id: string; name: string }>; recipientEmail?: string | null;
};
type ReportScheduleInput = { name: string; kind: string; config: ReportConfig; frequency: Frequency; format: ReportFormat; recipientIds: string[]; recipientEmail?: string; enabled: boolean };
export type ReportRunItem = { id: string; name: string; kind: string; config: ReportConfig; format: string; rowCount: number; trigger: 'manual' | 'schedule'; by: string | null; at: string };

const DAY_MS = 86_400_000;

/** «Эта неделя», «Прошлая неделя», «Этот месяц», «Прошлый месяц», «Этот год» in the person's own time; weeks start on Monday. */
function calendarBounds(period: ReportPeriod, now: Date): { from: string; to: string } {
  const year = now.getFullYear();
  const month = now.getMonth();
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  const range = (from: Date, to: Date = now) => ({ from: from.toISOString(), to: to.toISOString() });
  if (period === 'week') return range(new Date(year, month, monday));
  if (period === 'pweek') return range(new Date(year, month, monday - 7), new Date(new Date(year, month, monday).getTime() - 1));
  if (period === 'month') return range(new Date(year, month, 1));
  if (period === 'pmonth') return range(new Date(year, month - 1, 1), new Date(new Date(year, month, 1).getTime() - 1));
  return range(new Date(year, 0, 1));
}

/** The period of a config as the two moments the server reads (a preset is counted back from now, a custom one is whole days). */
export function periodBounds(config: Pick<ReportConfig, 'period' | 'from' | 'to'>, now: Date = new Date()): { from?: string; to?: string } {
  if (config.period === 'all') return {};
  if (config.period === 'custom') {
    if (!config.from || !config.to) return {};
    return { from: new Date(`${config.from}T00:00:00`).toISOString(), to: new Date(`${config.to}T23:59:59.999`).toISOString() };
  }
  const days = Number(config.period);
  if (!days) return calendarBounds(config.period, now);
  return { from: new Date(now.getTime() - days * DAY_MS).toISOString(), to: now.toISOString() };
}

const withLang = (path: string, lang: string) => `${path}${path.includes('?') ? '&' : '?'}lang=${encodeURIComponent(lang)}`;
const json = (body: unknown) => ({ body: JSON.stringify(body) });

function progressQueryString(config: ReportConfig, page: number, pageSize: number, lang: string): string {
  const params = new URLSearchParams({ dimension: config.dimension ?? 'users', page: String(page), pageSize: String(pageSize), lang });
  const bounds = periodBounds(config);
  if (bounds.from) params.set('from', bounds.from);
  if (bounds.to) params.set('to', bounds.to);
  if (config.departmentId) { params.set('departmentId', config.departmentId); params.set('includeDescendants', 'true'); }
  if (config.groupId) params.set('groupId', config.groupId);
  if (config.managerId) params.set('managerId', config.managerId);
  if (config.courseIds?.length) params.set('courseIds', config.courseIds.join(','));
  if (config.role) params.set('role', config.role);
  if (config.state) params.set('state', config.state);
  if (config.search) params.set('search', config.search);
  if (config.sort) params.set('sort', config.sort);
  if (config.direction) params.set('direction', config.direction);
  return params.toString();
}

export const getProgress = (config: ReportConfig, page: number, pageSize: number, lang: string, signal?: AbortSignal) =>
  apiRequest<ProgressResponse>(`/reports/progress?${progressQueryString(config, page, pageSize, lang)}`, { signal });

export const listTemplates = (lang: string) => apiRequest<{ templates: TemplateInfo[] }>(withLang('/reports/library/templates', lang)).then((result) => result.templates);
export const runReport = (kind: string, config: ReportConfig, lang: string, signal?: AbortSignal) =>
  apiRequest<ReportTable>(withLang('/reports/library/run', lang), { method: 'POST', signal, ...json({ kind, config }) });
export const exportReport = (kind: string, config: ReportConfig, format: ReportFormat, lang: string) =>
  apiRequest<ReportFile>(withLang('/reports/library/export', lang), { method: 'POST', ...json({ kind, config, format }) });
export const listSavedReports = () => apiRequest<{ items: SavedReport[] }>('/reports/library/saved').then((result) => result.items);
export const createSavedReport = (name: string, kind: string, config: ReportConfig) =>
  apiRequest<SavedReport>('/reports/library/saved', { method: 'POST', ...json({ name, kind, config }) });
export const updateSavedReport = (id: string, input: { name?: string; config?: ReportConfig }) =>
  apiRequest<SavedReport>(`/reports/library/saved/${id}`, { method: 'PATCH', ...json(input) });
export const deleteSavedReport = (id: string) => apiRequest<{ status: 'deleted' }>(`/reports/library/saved/${id}`, { method: 'DELETE' });
export const listSchedules = () => apiRequest<{ items: ReportScheduleItem[] }>('/reports/library/schedules').then((result) => result.items);
export const createSchedule = (input: ReportScheduleInput) => apiRequest<ReportScheduleItem>('/reports/library/schedules', { method: 'POST', ...json(input) });
export const updateSchedule = (id: string, input: Partial<ReportScheduleInput>) => apiRequest<ReportScheduleItem>(`/reports/library/schedules/${id}`, { method: 'PATCH', ...json(input) });
export const deleteSchedule = (id: string) => apiRequest<{ status: 'deleted' }>(`/reports/library/schedules/${id}`, { method: 'DELETE' });
export const runScheduleNow = (id: string, lang: string) => apiRequest<{ status: 'sent'; rowCount: number }>(withLang(`/reports/library/schedules/${id}/run`, lang), { method: 'POST' });
export const listReportHistory = () => apiRequest<{ items: ReportRunItem[] }>('/reports/library/history').then((result) => result.items);
