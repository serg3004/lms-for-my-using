import { apiRequest } from '../apiClient.js';
import { askConfirmation } from '../confirmIdentity.js';

export const getConfirmationState = () => apiRequest<{ confirmed: boolean; needsCode: boolean }>('/auth/confirm');

export const confirmIdentity = (password: string, code: string | undefined) =>
  apiRequest('/auth/confirm', { method: 'POST', body: JSON.stringify({ password, ...(code ? { code } : {}) }) });

/** For a file built in the browser from the people already on the screen: asks first, as a server export would. */
export async function ensureConfirmed(): Promise<boolean> {
  const state = await getConfirmationState().catch(() => null);
  if (!state) return false;
  return state.confirmed || askConfirmation();
}

/** Runs a download built in the browser once the person is known to be themselves. */
export function afterConfirmation(work: () => unknown): void {
  void ensureConfirmed().then((confirmed) => { if (confirmed) void work(); });
}
