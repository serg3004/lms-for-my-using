import { clearOfflineReading } from '../features/longread-offline/store.js';
import { apiRequest } from './apiClient.js';
import { forgetPerson } from './deviceData.js';

export async function logout() {
  await clearOfflineReading().catch(() => undefined);
  await apiRequest('/auth/logout', { method: 'POST' });
  // Only after the server ended the session: a failed sign-out leaves the person signed in, with their data.
  forgetPerson();
}
