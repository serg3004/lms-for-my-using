import { apiRequest } from '../apiClient.js';
import type { ChecklistInstanceSummary } from './types.js';

export type ChecklistSignatureInput = { signature: string; signerName: string };

/** Plan 28.11 (9): the signature of the checked person on a sheet that is being filled in. */
export const signChecklistInstance = (instanceId: string, input: ChecklistSignatureInput) =>
  apiRequest<ChecklistInstanceSummary>(`/checklist-instances/${encodeURIComponent(instanceId)}/signature`, { method: 'POST', body: JSON.stringify(input) });
