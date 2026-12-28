import { apiRequest } from '../apiClient.js';

/** Stage 27.21: spaces of an account (API: `/account/spaces`, `POST /auth/switch-organization`). */

/** The eight colours of the reference. A space made earlier may keep another one. */
export const SPACE_COLORS = ['#4f46e5', '#067647', '#b54708', '#c11574', '#0e7090', '#6941c6', '#b42318', '#344054'] as const;

type SpaceAdmin = { id: string; name: string; email: string; owner: boolean; invited: boolean };
export type Space = { id: string; name: string; slug: string; color: string; archived: boolean; current: boolean; users: number; courses: number; assignments: number; admins: SpaceAdmin[] };
export type SpacesList = {
  accountName: string | null;
  isOwner: boolean;
  owner: { name: string; email: string } | null;
  currentOrganizationId: string;
  canCreate: boolean;
  spaces: Space[];
};

const json = (body: unknown) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const base = '/account/spaces';
const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

export const listSpaces = (signal?: AbortSignal) => apiRequest<SpacesList>(base, { signal });
export const createSpace = (input: { name: string; color: string }) => apiRequest<{ id: string }>(base, { method: 'POST', ...json(input) });
export const updateSpace = (id: string, input: { name?: string; color?: string }) => apiRequest<{ id: string }>(one(id), { method: 'PATCH', ...json(input) });
export const addSpaceAdmin = (id: string, input: { email: string; firstName: string; lastName: string }) => apiRequest<{ id: string }>(`${one(id)}/admins`, { method: 'POST', ...json(input) });
export const removeSpaceAdmin = (id: string, userId: string) => apiRequest<{ id: string }>(`${one(id)}/admins/${encodeURIComponent(userId)}`, { method: 'DELETE' });
export const archiveSpace = (id: string) => apiRequest<{ id: string }>(`${one(id)}/archive`, { method: 'POST' });
export const restoreSpace = (id: string) => apiRequest<{ id: string }>(`${one(id)}/restore`, { method: 'POST' });

/** The new session is set in cookies by the answer; the caller reloads the page so every screen starts in the new space. */
export const switchSpace = (organizationId: string) => apiRequest<{ accessToken: string }>('/auth/switch-organization', { method: 'POST', ...json({ organizationId }) });
