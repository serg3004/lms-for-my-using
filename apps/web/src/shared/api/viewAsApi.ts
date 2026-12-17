import { apiRequest } from '../apiClient.js';
import { clearViewAs, writeViewAs } from '../viewAs.js';
import { getHomePath } from '../accountSwitcher.js';
import type { CurrentUser } from './types.js';

/** Opens the view-only look at one colleague and moves to the first screen of their main role. */
export async function openViewAs(userId: string) {
  const result = await apiRequest<{ viewAsToken: string; expiresAt: string; user: CurrentUser }>('/auth/view-as/start', { method: 'POST', body: JSON.stringify({ userId }) });
  writeViewAs({ token: result.viewAsToken, expiresAt: result.expiresAt, userId });
  window.location.assign(getHomePath(result.user.roles));
}

/** Closes the view (the server writes it to the audit log) and returns to the people list. */
export async function closeViewAs() {
  try { await apiRequest('/auth/view-as/end', { method: 'POST' }); } catch { /* the token expires by itself */ }
  clearViewAs();
  window.location.assign('/admin/users');
}
