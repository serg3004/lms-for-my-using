import { apiRequest } from '../apiClient.js';

/** Stage 27.13: client of the home page of an administrator, «Единый дашборд» and the key for BI tools (API: `/reports/admin-home`, `/reports/bi/...`). */

type Point = { date: string; value: number };
export type HomeActivityType = 'user_added' | 'certificate_issued' | 'assignment_created' | 'course_completed';

export type AdminHome = {
  generatedAt: string;
  truncated: boolean;
  onboarding: { structure: boolean; people: boolean; course: boolean; assignment: boolean };
  kpi: {
    users: { total: number; last30: number; spark: number[] };
    courses: { total: number; published: number };
    completion: { percent: number; deltaMonth: number };
    certificates: { total: number; last30: number; spark: number[] };
  };
  series: { completions: Point[]; assignments: Point[] };
  attention: { invitedUsers: number; overdue: number; overdueAssignmentIds: string[]; draftCourses: number; outOfZone: number };
  funnel: { assigned: number; started: number; passed: number; certificates: number };
  departments: Array<{ id: string; name: string; assigned: number; percent: number }>;
  deadlines: Array<{ userId: string; name: string; courseId: string; course: string; dueAt: string; percent: number; overdue: boolean }>;
  activity: Array<{ type: HomeActivityType; group: 'learning' | 'people' | 'certificates'; id: string; date: string; name: string; course: string | null }>;
  heatmap: { departments: Array<{ id: string; name: string }>; courses: Array<{ id: string; title: string }>; cells: Array<Array<number | null>> };
};

export type SystemCheckKey = 'api' | 'database' | 'storage' | 'mail' | 'antivirus' | 'jobs';
export type SystemStatus = { checkedAt: string; checks: Array<{ key: SystemCheckKey; state: 'ok' | 'warn' | 'error' | 'off'; ms?: number; detail?: string }> };

export type BiSummary = {
  truncated: boolean;
  tiles: { completion: number; overdue: number; checksClean: number | null; checksViolations: number; outOfZone: number; readings: number; certificates: number; employees: number };
  departments: Array<{ id: string; name: string; assigned: number; percent: number }>;
};
export type BiDatasetKey = 'learning' | 'checks' | 'structure' | 'summary';
export type BiFile = { dataset: BiDatasetKey; head: string[]; rows: Array<Array<string | number>>; csv: string; filename: string };
export type BiAccess = { enabled: boolean; hint: string | null; createdAt: string | null; lastUsedAt: string | null };

export function getAdminHome(bounds: { from?: string; to?: string }, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (bounds.from) params.set('from', bounds.from);
  if (bounds.to) params.set('to', bounds.to);
  return apiRequest<AdminHome>(`/reports/admin-home?${params.toString()}`, { signal });
}

export const getSystemStatus = (signal?: AbortSignal) => apiRequest<SystemStatus>('/reports/system-status', { signal });
export const getBiSummary = (signal?: AbortSignal) => apiRequest<BiSummary>('/reports/bi/summary', { signal });
export const getBiFile = (dataset: BiDatasetKey, lang: string) => apiRequest<BiFile>(`/reports/bi/export/${dataset}?lang=${encodeURIComponent(lang)}`);
export const getBiAccess = (signal?: AbortSignal) => apiRequest<BiAccess>('/reports/bi/access', { signal });
export const enableBiAccess = () => apiRequest<{ key: string; hint: string }>('/reports/bi/access/enable', { method: 'POST' });
export const disableBiAccess = () => apiRequest<{ enabled: false }>('/reports/bi/access/disable', { method: 'POST' });
