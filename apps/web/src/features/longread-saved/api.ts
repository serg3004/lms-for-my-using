import { apiRequest, UPLOAD_TIMEOUT_MS } from '../../shared/apiClient.js';
import type { LongreadBlockSettings } from '@lms/shared/longread-theme';

export type SavedBlockInfo = { id: string; name: string; type: string; author: string; createdAt: string; canDelete: boolean };
export type SavedBlockContent = { type: string; schemaVersion: number; title: string | null; content: Record<string, unknown>; settings?: LongreadBlockSettings };

export const listSavedBlocks = () => apiRequest<SavedBlockInfo[]>('/longread-saved-blocks');
export const deleteSavedBlock = (id: string) => apiRequest<SavedBlockInfo[]>(`/longread-saved-blocks/${id}`, { method: 'DELETE' });
export const saveBlock = (longreadId: string, blockId: string, name: string) => apiRequest<{ id: string }>(`/longreads/${longreadId}/saved-blocks`, { method: 'POST', body: JSON.stringify({ blockId, name }) });
/** The files are copied on the server, so the answer may take as long as an upload. */
export const takeSavedBlock = (longreadId: string, id: string) => apiRequest<SavedBlockContent>(`/longreads/${longreadId}/saved-blocks/${id}`, { method: 'POST' }, UPLOAD_TIMEOUT_MS);
