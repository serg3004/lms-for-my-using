import { apiRequest } from '../apiClient.js';

/** Stage 27.16: the analytics of the longread library and the dashboards of a person (API: `/longread-analytics`). */
export type OverviewPeriod = 'week' | 'month' | 'quarter' | 'custom';
export type OverviewQuery = { period: OverviewPeriod; from?: string; to?: string; longreadId?: string; userId?: string };
export type LongreadOverview = {
  period: { from: string; to: string };
  longreads: { id: string; title: string }[];
  employees: { id: string; name: string }[];
  kpi: { views: number; readers: number; finishedPercent: number; medianMinutes: number | null; answeredPercent: number; notes: number };
  stops: { title: string; percent: number; readers: number }[];
  perDay: { day: string; views: number }[];
  top: { id: string; title: string; readers: number; views: number; finishedPercent: number; averageProgress: number }[];
  departments: { name: string | null; readers: number; finishedPercent: number }[];
};
export const CARD_IDS = ['kpi', 'stops', 'perDay', 'top', 'departments'] as const;
export type CardId = (typeof CARD_IDS)[number];
export type CardSize = 's' | 'm' | 'l';
export type DashboardCard = { id: CardId; size: CardSize; hidden: boolean };
export type Dashboard = { id: string; name: string; cards: DashboardCard[]; position: number };

export const getLongreadOverview = (query: OverviewQuery, signal?: AbortSignal) => {
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return apiRequest<LongreadOverview>(`/longread-analytics/overview?${params}`, { signal });
};
export const listLongreadDashboards = () => apiRequest<{ items: Dashboard[] }>('/longread-analytics/dashboards').then((response) => response.items);
export const createLongreadDashboard = (name: string) => apiRequest<Dashboard>('/longread-analytics/dashboards', { method: 'POST', body: JSON.stringify({ name }) });
export const updateLongreadDashboard = (id: string, input: { name?: string; cards?: DashboardCard[] }) =>
  apiRequest<Dashboard>(`/longread-analytics/dashboards/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
export const deleteLongreadDashboard = (id: string) => apiRequest<{ ok: true }>(`/longread-analytics/dashboards/${encodeURIComponent(id)}`, { method: 'DELETE' });
