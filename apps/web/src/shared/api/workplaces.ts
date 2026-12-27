import { apiRequest } from '../apiClient.js';

/** Stage 27.18: workplaces with QR codes, the check map and its rules (API: `/workplaces/...`). */

export const WORKPLACE_KINDS = ['checklist', 'course', 'material', 'longread'] as const;
export type WorkplaceKind = (typeof WORKPLACE_KINDS)[number];

export type Workplace = {
  id: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  kind: WorkplaceKind;
  targetId: string;
  /** Null when the object it opens was deleted: the code then answers «not found». */
  targetTitle: string | null;
  token: string;
  latitude: number | null;
  longitude: number | null;
  /** A place of the check map that needs no code: it is not shown among the codes. */
  mapOnly: boolean;
};
export type WorkplaceInput = { name: string; departmentId: string | null; kind: WorkplaceKind; targetId: string; latitude: number | null; longitude: number | null; mapOnly: boolean };
export type ResolvedWorkplace = { id: string; name: string; departmentName: string | null; kind: WorkplaceKind; targetId: string; targetTitle: string };

export type GeoPolicy = 'off' | 'optional' | 'required';
export type GeoRules = { policy: GeoPolicy; radiusMeters: number; lowThreshold: number; requirePhoto: boolean };
export type GeoState = 'ok' | 'warn' | 'far' | 'unknown';
export type GeoPoint = {
  id: string;
  /** null for a check the employee filled in alone. */
  sessionId: string | null;
  at: string;
  capturePoint: 'start' | 'end';
  checklistId: string;
  checklistTitle: string;
  observerName: string;
  subjectName: string;
  percentage: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  workplace: { id: string; name: string; latitude: number; longitude: number } | null;
  distanceMeters: number | null;
  state: GeoState;
};
export type GeoMap = { rules: GeoRules; days: number; truncated: boolean; points: GeoPoint[] };

const json = (body: unknown) => ({ body: JSON.stringify(body) });

/** The address printed in the QR code of a workplace. */
export const workplaceLink = (token: string) => `${window.location.origin}/w/${encodeURIComponent(token)}`;

export const listWorkplaces = (signal?: AbortSignal) => apiRequest<{ items: Workplace[] }>('/workplaces', { signal }).then((result) => result.items);
export const createWorkplace = (input: WorkplaceInput) => apiRequest<Workplace>('/workplaces', { method: 'POST', ...json(input) });
export const updateWorkplace = (id: string, input: Partial<WorkplaceInput>) => apiRequest<Workplace>(`/workplaces/${encodeURIComponent(id)}`, { method: 'PATCH', ...json(input) });
export const deleteWorkplace = (id: string) => apiRequest<null>(`/workplaces/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const resolveWorkplace = (token: string, signal?: AbortSignal) => apiRequest<ResolvedWorkplace>(`/workplaces/resolve/${encodeURIComponent(token)}`, { signal });
export const getGeoMap = (days: number, signal?: AbortSignal) => apiRequest<GeoMap>(`/workplaces/geo-map?days=${days}`, { signal });
export const setGeoRules = (input: { policy?: GeoPolicy; radiusMeters?: number; requirePhoto?: boolean }) => apiRequest<GeoRules>('/workplaces/geo-rules', { method: 'PUT', ...json(input) });
