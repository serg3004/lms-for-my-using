import { apiRequest } from '../apiClient.js';
import { longreadPath } from './longreads.js';

export type BlockReactions = { counts: Record<string, number>; mine: string | null };

export const listLongreadReactions = (id: string, signal?: AbortSignal) => apiRequest<Record<string, BlockReactions>>(`${longreadPath(id)}/reactions`, { signal });
export const saveLongreadReaction = (id: string, blockId: string, emoji: string | null) =>
  apiRequest<BlockReactions>(`${longreadPath(id)}/reactions/${encodeURIComponent(blockId)}`, { method: 'PUT', body: JSON.stringify({ emoji }) });
