import type { RightKey, SystemRole } from '@lms/shared/role-rights';

import { apiRequest } from '../apiClient.js';

/** Stage 28.9: client of the matrix «Роли и права» and the role cards. The server decides; this only carries the requests. */
export type RoleColumn = {
  key: string;
  system: boolean;
  userCount: number;
  rights: RightKey[];
  /** Custom roles only. */
  name?: string;
  description?: string | null;
  color?: string | null;
  version?: number;
};
export type RoleMatrix = { roles: RoleColumn[] };
export type RightChange = { role: string; right: RightKey; granted: boolean };

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const getRoleMatrix = () => apiRequest<RoleMatrix>('/role-rights');
export const saveRoleRights = (changes: RightChange[]) => apiRequest<RoleMatrix>('/role-rights', json('PUT', { changes }));
export const createRightsRole = (input: { name: string; description: string | null; color: string; basedOn: string | null }) => apiRequest<RoleMatrix>('/role-rights/roles', json('POST', input));
export const editRightsRole = (id: string, input: { version: number; name: string; description: string | null; color: string }) =>
  apiRequest<RoleMatrix>(`/role-rights/roles/${encodeURIComponent(id)}`, json('PATCH', input));
export const getUserRights = (userId: string) => apiRequest<{ roles: Array<SystemRole | string>; rights: RightKey[] }>(`/role-rights/users/${encodeURIComponent(userId)}`);
