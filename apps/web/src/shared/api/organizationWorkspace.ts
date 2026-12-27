import { apiRequest } from '../apiClient.js';

/** Stage 28.8: the screens «Организационная структура» and «Должности» (API: `/org-structure/...`). */

export type TeamRole = 'deputy' | 'hrbp' | 'mentor' | 'trainer';
export const TEAM_ROLES: readonly TeamRole[] = ['deputy', 'hrbp', 'mentor', 'trainer'];

export type OrgDepartment = {
  id: string;
  parentId: string | null;
  name: string;
  code: string | null;
  description: string | null;
  departmentTypeId: string | null;
  address: string | null;
  timezone: string | null;
  language: string | null;
  status: 'active' | 'archived';
  seeBelow: boolean;
  headId: string | null;
  workplaces: number;
  teamMembers: { id: string; userId: string; role: TeamRole }[];
};
export type OrgPerson = {
  id: string;
  firstName: string;
  lastName: string;
  status: 'active' | 'invited' | 'suspended';
  role: 'admin' | 'manager' | 'instructor' | 'mentor' | 'learner';
  departmentId: string | null;
  positionId: string | null;
  position: string | null;
  learning: { assigned: number; completed: number; overdue: number } | null;
};
export type OrgOverview = { departments: OrgDepartment[]; people: OrgPerson[] };

export type Transfer = { id: string; userId: string; fromId: string; toId: string; note: string | null; at: string };

type SyncSource = 'hr' | 'ad' | 'c1' | 'api';
type SyncSchedule = 'hourly' | 'daily' | 'weekly';
export type SyncState = {
  source: SyncSource;
  schedule: SyncSchedule;
  enabled: boolean;
  lastCheckedAt: string | null;
  report: { departmentsWithoutHead: number; peopleWithoutPosition: number; repeatedEmails: number; staleSignIns: number } | null;
};
export type StructureLines = { lines: { path: string[]; exists: boolean }[]; created: number };

export type PositionOverview = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: 'active' | 'archived';
  people: number;
  courses: { id: string; courseId: string; title: string; requirement: 'REQUIRED' | 'OPTIONAL'; dueDays: number | null }[];
};

const send = (method: string, body?: unknown) => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const id = encodeURIComponent;

export const getOrgOverview = (signal?: AbortSignal) => apiRequest<OrgOverview>('/org-structure/overview', { signal });
export const setDepartmentHead = (departmentId: string, userId: string | null) => apiRequest<{ headId: string | null }>(`/org-structure/departments/${id(departmentId)}/head`, send('PUT', { userId }));
export const setSeeBelow = (departmentId: string, seeBelow: boolean) => apiRequest<{ seeBelow: boolean }>(`/org-structure/departments/${id(departmentId)}/see-below`, send('PATCH', { seeBelow }));
export const addTeamMember = (departmentId: string, userId: string, role: TeamRole) => apiRequest<{ id: string }>(`/org-structure/departments/${id(departmentId)}/team`, send('POST', { userId, role }));
export const removeTeamMember = (memberId: string) => apiRequest<{ removed: boolean }>(`/org-structure/team-members/${id(memberId)}`, send('DELETE'));
export const dissolveDepartment = (departmentId: string) => apiRequest<{ movedTo: string; children: number; people: number }>(`/org-structure/departments/${id(departmentId)}/dissolve`, send('POST'));

export const getTransfers = (signal?: AbortSignal) => apiRequest<Transfer[]>('/org-structure/transfers', { signal });
export const transferPeople = (input: { userIds: string[]; departmentId: string; note?: string }) => apiRequest<{ moved: number; skipped: number }>('/org-structure/transfers', send('POST', input));

export const getSyncState = (signal?: AbortSignal) => apiRequest<SyncState>('/org-structure/sync', { signal });
export const saveSyncState = (input: Pick<SyncState, 'source' | 'schedule' | 'enabled'>) => apiRequest<SyncState>('/org-structure/sync', send('PUT', input));
export const checkStructure = () => apiRequest<SyncState>('/org-structure/sync/check', send('POST'));
export const importStructureLines = (text: string, apply: boolean) => apiRequest<StructureLines>('/org-structure/lines', send('POST', { text, apply }));

export const getPositionsOverview = (signal?: AbortSignal) => apiRequest<PositionOverview[]>('/org-structure/positions', { signal });
export const setPositionCourseList = (positionId: string, courseIds: string[]) => apiRequest<{ courseIds: string[] }>(`/org-structure/positions/${id(positionId)}/courses`, send('PUT', { courseIds }));
export const applyPositionToPeople = (positionId: string) => apiRequest<{ assigned: number }>(`/org-structure/positions/${id(positionId)}/apply`, send('POST'));
