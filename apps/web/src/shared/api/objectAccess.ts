import { apiRequest } from '../apiClient.js';

/** Stage 27.15: client of «Доступ к объекту», «Обсуждение» and «История изменений» (API: `/object-access`, `/object-comments`, `/object-history`). */

export type ObjectType = 'course' | 'checklist' | 'longread' | 'assessment' | 'department';
export type AccessLevel = 'view' | 'edit';
export type AccessMember = { userId: string; name: string; email: string; level: AccessLevel };
export type ObjectAccess = { mode: 'all' | 'selected'; level: AccessLevel; members: AccessMember[] };
export type ObjectComment = { id: string; body: string; createdAt: string; authorId: string; author: string; mine: boolean };
export type HistoryRow = { id: string; action: string; summary: string; at: string; actor: string | null };
export type AccessCandidate = { id: string; name: string; email: string };

const path = (type: ObjectType, id: string) => `${encodeURIComponent(type)}/${encodeURIComponent(id)}`;

export const getObjectAccess = (type: ObjectType, id: string) => apiRequest<ObjectAccess>(`/object-access/${path(type, id)}`);
export const setObjectAccess = (type: ObjectType, id: string, input: { mode: 'all' | 'selected'; members: Array<{ userId: string; level: AccessLevel }> }) =>
  apiRequest<ObjectAccess>(`/object-access/${path(type, id)}`, { method: 'PUT', body: JSON.stringify(input) });
export const listAccessCandidates = (search: string) =>
  apiRequest<{ items: AccessCandidate[] }>(`/object-access/candidates${search ? `?search=${encodeURIComponent(search)}` : ''}`).then((response) => response.items);

export const listObjectComments = (type: ObjectType, id: string) =>
  apiRequest<{ items: ObjectComment[] }>(`/object-comments?targetType=${encodeURIComponent(type)}&targetId=${encodeURIComponent(id)}`).then((response) => response.items);
export const addObjectComment = (type: ObjectType, id: string, body: string) =>
  apiRequest<{ id: string }>('/object-comments', { method: 'POST', body: JSON.stringify({ targetType: type, targetId: id, body }) });
export const deleteObjectComment = (commentId: string) => apiRequest<{ ok: true }>(`/object-comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });

export const listObjectHistory = (type: ObjectType, id: string, page = 1) =>
  apiRequest<{ items: HistoryRow[]; total: number; page: number; pageSize: number }>(`/object-history/${path(type, id)}?page=${page}&pageSize=50`);
