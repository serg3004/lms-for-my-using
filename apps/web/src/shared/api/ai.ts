import type { AiAskInput, AiDraft, AiDraftInput, AiSettings, AiSettingsInput, AiStatus, AiUsage } from '@lms/shared/ai';
import { apiRequest } from '../apiClient.js';

/** PR 560: the AI layer. `getAiStatus` is what editors ask; the rest is for the administrator. */
export const getAiStatus = () => apiRequest<AiStatus>('/ai/status');
export const getAiSettings = () => apiRequest<AiSettings>('/ai/settings');
export const saveAiSettings = (input: AiSettingsInput) => apiRequest<AiSettings>('/ai/settings', { method: 'PUT', body: JSON.stringify(input) });
export const getAiUsage = () => apiRequest<AiUsage>('/ai/usage');
export const requestAiDraft = (input: AiDraftInput) => apiRequest<AiDraft>('/ai/draft', { method: 'POST', body: JSON.stringify(input) });

export const requestAnimationDraft = (input: import('@lms/shared/ai').AiAnimationInput) =>
  apiRequest<import('@lms/shared/ai').AiAnimationDraft>('/ai/draft', { method: 'POST', body: JSON.stringify(input) });

/** Stage 27.20: a question to the helper (the helper window and the trial chat). */
export const askAi = (input: AiAskInput) => apiRequest<AiDraft>('/ai/ask', { method: 'POST', body: JSON.stringify(input) });
