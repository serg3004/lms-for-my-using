import { clearOfflineReading } from '../features/longread-offline/store.js';
import { apiRequest } from './apiClient.js';

export async function logout() {
  await clearOfflineReading().catch(() => undefined);
  await apiRequest('/auth/logout', { method: 'POST' });
}
