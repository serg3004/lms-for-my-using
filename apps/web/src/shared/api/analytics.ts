import { apiRequest } from '../apiClient.js';

/** Stage 28.6: client of the dashboard of the analytics page, its saved layouts and the report builder. */

type Counts = { assigned: number; passed: number; failed: number; inProgress: number; notStarted: number; overdue: number; percent: number; avgScore: number | null };
export type NamedCounts = Counts & { id: string; name: string };
export type OverviewResponse = {
  truncated: boolean;
  kpi: Counts & { activeUsers: number; courses: number; certificates: number };
  series: Array<{ date: string; value: number }>;
  byDepartment: NamedCounts[];
  overdueByCourse: NamedCounts[];
  ranking: NamedCounts[];
  courseTable: NamedCounts[];
  scoreBands: number[];
  heatmap: number[][];
  materialTypes: Array<{ type: string; count: number }>;
  options: { courses: Array<{ id: string; title: string }>; users: Array<{ id: string; name: string }> };
};

export type DashboardPeriod = 'week' | 'month' | 'quarter' | 'year';
export const DASHBOARD_DAYS: Record<DashboardPeriod, number> = { week: 7, month: 30, quarter: 90, year: 365 };

export type PanelSize = 's' | 'm' | 'l';
export type Board = { id: string; name: string; order: string[]; sizes: Record<string, PanelSize>; hidden: string[] };
export type Dashboards = { activeId: string; boards: Board[] };

export type BuilderChart = 'hbar' | 'bar' | 'line' | 'donut' | 'table' | 'heat';
export type BuilderConfig = {
  ds: 'assign' | 'results' | 'users' | 'mats';
  measure: string;
  dim: string;
  dim2: string;
  period: '0' | '30' | '90' | '180' | '365' | 'custom';
  from?: string;
  to?: string;
  filterDim: string;
  filterValue: string;
  chart: BuilderChart;
  top: '5' | '10' | '20' | '0';
  sort: 'desc' | 'asc' | 'name';
};
export type BuilderResult = {
  records: number;
  total: number;
  previous: number | null;
  items: Array<{ key: string; value: number; count: number }>;
  heat: { cols: string[]; rows: Array<{ key: string; cells: Array<number | null> }> } | null;
  filterValues: string[];
};
export type SavedBuilderReport = { id: string; name: string; config: BuilderConfig };

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export function getOverview(input: { period: DashboardPeriod; courseId: string; userId: string }, signal?: AbortSignal, now: Date = new Date()) {
  const params = new URLSearchParams({
    from: new Date(now.getTime() - DASHBOARD_DAYS[input.period] * 86_400_000).toISOString(),
    to: now.toISOString(),
    tzOffset: String(now.getTimezoneOffset()),
  });
  if (input.courseId) params.set('courseIds', input.courseId);
  if (input.userId) params.set('userId', input.userId);
  return apiRequest<OverviewResponse>(`/reports/analytics-overview?${params.toString()}`, { signal });
}

export const getDashboards = (signal?: AbortSignal) => apiRequest<Dashboards>('/reports/dashboards', { signal });
export const saveDashboards = (value: Dashboards) => apiRequest<Dashboards>('/reports/dashboards', { method: 'PUT', ...json(value) });

export const buildReport = (config: BuilderConfig, lang: string, signal?: AbortSignal) =>
  apiRequest<BuilderResult>(`/reports/builder?lang=${encodeURIComponent(lang)}`, { method: 'POST', signal, ...json(config) });
export const listBuilderReports = () => apiRequest<{ items: SavedBuilderReport[] }>('/reports/builder/saved').then((result) => result.items);
export const createBuilderReport = (name: string, config: BuilderConfig) => apiRequest<SavedBuilderReport>('/reports/builder/saved', { method: 'POST', ...json({ name, config }) });
export const deleteBuilderReport = (id: string) => apiRequest<{ status: 'deleted' }>(`/reports/builder/saved/${id}`, { method: 'DELETE' });

/** The numbers of all time, for the summary window of the home page. */
export const getAllTimeOverview = (signal?: AbortSignal) => apiRequest<OverviewResponse>('/reports/analytics-overview', { signal });
