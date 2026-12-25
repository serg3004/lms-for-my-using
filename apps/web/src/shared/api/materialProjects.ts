import { apiRequest } from '../apiClient.js';

/** Stage 27.14: client of the projects of «Учебные материалы» (API: `/material-projects`). */

type ProjectRole = 'owner' | 'editor' | 'assigner' | 'viewer';
export type MemberRole = Exclude<ProjectRole, 'owner'>;
export type ItemKind = 'folder' | 'course' | 'path' | 'longread' | 'checklist' | 'test' | 'task' | 'link' | 'material';
export type RefType = 'course' | 'assessment' | 'checklist' | 'longread' | 'material';

export type ProjectListItem = {
  id: string; name: string; orgAccess: 'none' | 'view'; role: ProjectRole;
  members: Array<{ id: string; name: string }>; memberCount: number;
};
type ProjectMember = { userId: string; name: string; email: string; role: ProjectRole };
export type ProjectDetail = { id: string; name: string; orgAccess: 'none' | 'view'; role: ProjectRole; members: ProjectMember[] };
export type ProjectItem = {
  id: string; projectId: string; projectName: string | null; parentId: string | null; kind: ItemKind; title: string;
  refType: RefType | null; refId: string | null; missing: boolean; url: string | null; color: string | null; updatedAt: string; deletedAt: string | null; favorite: boolean;
  /** Stage 28.3: who made the record and, for a course, to how many people it is assigned. */
  author: string | null; authorId: string | null; assignments: number | null;
};
type ProjectItems = { items: ProjectItem[]; path: Array<{ id: string; title: string }> };
export type MemberCandidate = { id: string; name: string; email: string };

const base = '/material-projects';
const item = (projectId: string, itemId: string) => `${base}/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}`;
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const listProjects = (signal?: AbortSignal) => apiRequest<{ items: ProjectListItem[] }>(base, { signal });
export const createProject = (name: string) => apiRequest<{ id: string; name: string }>(base, json('POST', { name }));
export const getProject = (id: string, signal?: AbortSignal) => apiRequest<ProjectDetail>(`${base}/${encodeURIComponent(id)}`, { signal });
export const updateProject = (id: string, input: { name?: string; orgAccess?: 'none' | 'view' }) => apiRequest<{ id: string }>(`${base}/${encodeURIComponent(id)}`, json('PATCH', input));
export const deleteProject = (id: string) => apiRequest<{ id: string }>(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const listCandidates = (search: string, signal?: AbortSignal) => apiRequest<{ items: MemberCandidate[] }>(`${base}/candidates${search ? `?search=${encodeURIComponent(search)}` : ''}`, { signal }).then((response) => response.items);
export const addProjectMember = (id: string, userId: string, role: MemberRole) => apiRequest<ProjectDetail>(`${base}/${encodeURIComponent(id)}/members`, json('POST', { userId, role }));
export const setProjectMemberRole = (id: string, userId: string, role: MemberRole) => apiRequest<ProjectDetail>(`${base}/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, json('PATCH', { role }));
export const removeProjectMember = (id: string, userId: string) => apiRequest<ProjectDetail>(`${base}/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' });

export function listProjectItems(id: string, query: { parentId?: string | null; search?: string }, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  else if (query.parentId) params.set('parentId', query.parentId);
  return apiRequest<ProjectItems>(`${base}/${encodeURIComponent(id)}/items${params.size ? `?${params}` : ''}`, { signal });
}
export type NewItem = { kind: ItemKind; title: string; parentId?: string | null; refType?: RefType; refId?: string; url?: string; color?: string };
export const createProjectItem = (id: string, input: NewItem) => apiRequest<ProjectItem>(`${base}/${encodeURIComponent(id)}/items`, json('POST', input));
export const renameProjectItem = (id: string, itemId: string, title: string) => apiRequest<ProjectItem>(item(id, itemId), json('PATCH', { title }));
export const deleteProjectItem = (id: string, itemId: string) => apiRequest<{ id: string }>(item(id, itemId), { method: 'DELETE' });
export const restoreProjectItem = (id: string, itemId: string) => apiRequest<ProjectItem>(`${item(id, itemId)}/restore`, { method: 'POST', body: '{}' });
export const setProjectItemFavorite = (id: string, itemId: string, on: boolean) => apiRequest<{ id: string; favorite: boolean }>(`${item(id, itemId)}/favorite`, { method: on ? 'PUT' : 'DELETE' });

export const listRecentItems = (signal?: AbortSignal) => apiRequest<{ items: ProjectItem[] }>(`${base}/recent`, { signal }).then((response) => response.items);
export const listFavoriteItems = (signal?: AbortSignal) => apiRequest<{ items: ProjectItem[] }>(`${base}/favorites`, { signal }).then((response) => response.items);
export const listTrashItems = (signal?: AbortSignal) => apiRequest<{ items: ProjectItem[] }>(`${base}/trash`, { signal }).then((response) => response.items);
