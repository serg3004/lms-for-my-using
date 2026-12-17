import { apiRequest } from '../apiClient.js';

export type ImportKind = 'DEPARTMENTS' | 'MEMBERSHIPS';
export type ImportMode = 'CREATE_ONLY' | 'UPSERT';
export type ImportPreview = { valid: boolean; rowCount: number; errors: { row: number; field: string; message: string }[]; token?: string; expiresAt?: string };
export type OrgStructureEvent = {
  id: string;
  actorId: string | null;
  /** Resolved server-side (PR 315) so the history table shows a name instead of a raw UUID;
   *  null for a system-driven event or an actor who has since left the organization. */
  actorName: string | null;
  entityType: string;
  entityId: string | null;
  eventType: string;
  operationId: string;
  metadata: unknown;
  createdAt: string;
};

export function previewOrgStructureImport(file: File, kind: ImportKind, mode: ImportMode) {
  const form = new FormData(); form.append('file', file); form.append('kind', kind); form.append('mode', mode);
  return apiRequest<ImportPreview>('/org-structure/imports/preview', { method: 'POST', body: form });
}
export function commitOrgStructureImport(token: string) {
  return apiRequest<{ imported: number; operationId: string }>('/org-structure/imports/commit', { method: 'POST', body: JSON.stringify({ token }) });
}
export type OrgStructureCounts = { departments: number; positions: number; positionCourses: number; groups: number; historyEvents: number };

export function getOrgStructureCounts() {
  return apiRequest<OrgStructureCounts>('/org-structure/counts');
}
export const ORG_STRUCTURE_HISTORY_PAGE_SIZE = 25;

export function listOrgStructureHistory(page = 1) {
  return apiRequest<{ items: OrgStructureEvent[]; total: number; page: number; pageSize: number }>(`/org-structure/history?page=${page}&pageSize=${ORG_STRUCTURE_HISTORY_PAGE_SIZE}`);
}

// Stage 27.8: dynamic groups, structure snapshots and competencies.
export type GroupRule = { departmentId?: string; positionId?: string; role?: 'learner' | 'instructor' | 'mentor' | 'manager' | 'admin'; hiredWithinDays?: number };

export function previewGroupRule(rule: GroupRule) {
  return apiRequest<{ count: number }>('/groups/rule-preview', { method: 'POST', body: JSON.stringify({ rule }) });
}
export function syncDynamicGroup(groupId: string) {
  return apiRequest<{ groups: number; joined: number; left: number }>(`/groups/${encodeURIComponent(groupId)}/sync`, { method: 'POST' });
}

type OrgSnapshotSummary = { id: string; name: string; createdAt: string };
export type OrgSnapshotChange = { kind: 'added' | 'renamed' | 'moved' | 'removed'; departmentId: string; name: string; from?: string | null; to?: string | null };
type OrgSnapshotDetail = OrgSnapshotSummary & { tree: { id: string; name: string; parentId: string | null }[]; changes: OrgSnapshotChange[] };

export function listOrgSnapshots() {
  return apiRequest<OrgSnapshotSummary[]>('/org-structure/snapshots');
}
export function createOrgSnapshot(name: string) {
  return apiRequest<OrgSnapshotSummary>('/org-structure/snapshots', { method: 'POST', body: JSON.stringify({ name }) });
}
export function getOrgSnapshot(id: string) {
  return apiRequest<OrgSnapshotDetail>(`/org-structure/snapshots/${encodeURIComponent(id)}`);
}
export function deleteOrgSnapshot(id: string) {
  return apiRequest<{ deleted: boolean }>(`/org-structure/snapshots/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export type Competency = { id: string; name: string; courseIds: string[] };
type CompetencyRequirement = { positionId: string; competencyId: string; level: number };
type CompetencyGap = { userId: string; name: string; position: string; missing: { competencyId: string; name: string; required: number; current: number }[] };

export function getCompetencies() {
  return apiRequest<{ competencies: Competency[]; requirements: CompetencyRequirement[] }>('/competencies');
}
export function getCompetencyGaps() {
  return apiRequest<CompetencyGap[]>('/competencies/gaps');
}
export function saveCompetency(input: { id?: string; name: string; courseIds: string[] }) {
  const { id, ...body } = input;
  return apiRequest<{ id: string }>(id ? `/competencies/${encodeURIComponent(id)}` : '/competencies', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
}
export function deleteCompetency(id: string) {
  return apiRequest<{ deleted: boolean }>(`/competencies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
export function setCompetencyLevel(competencyId: string, positionId: string, level: number) {
  return apiRequest<CompetencyRequirement>(`/competencies/${encodeURIComponent(competencyId)}/positions/${encodeURIComponent(positionId)}`, { method: 'PUT', body: JSON.stringify({ level }) });
}
export function assignCompetencyGaps(userId: string) {
  return apiRequest<{ assigned: number }>(`/competencies/gaps/${encodeURIComponent(userId)}/assign`, { method: 'POST' });
}
