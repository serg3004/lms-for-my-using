import { apiRequest } from '../apiClient.js';

/** Stage 27.16: the cover (colour and icon) of a card in the library of longreads, tests and checklists (API: `/object-covers`). */
export type ObjectCoverType = 'longread' | 'assessment' | 'checklist';
type ObjectCover = { id: string; color: string | null; icon: string | null };

export const listObjectCovers = (type: ObjectCoverType) =>
  apiRequest<{ items: ObjectCover[] }>(`/object-covers?type=${encodeURIComponent(type)}`).then((response) => response.items);
export const setObjectCover = (type: ObjectCoverType, id: string, cover: { color: string | null; icon: string | null }) =>
  apiRequest<ObjectCover>(`/object-covers/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(cover) });
