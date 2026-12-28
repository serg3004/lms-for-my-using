import { apiRequest } from '../apiClient.js';

import type { TwoFactorChallenge } from './security.js';
import type { LoginResponse } from './types.js';

export const getGoogleClient = (organization: string) => apiRequest<{ clientId: string | null }>(`/auth/google?organization=${encodeURIComponent(organization)}`);
export const googleLogin = (input: { organizationId: string; idToken: string; nonce: string }) =>
  apiRequest<LoginResponse | TwoFactorChallenge>('/auth/google/login', { method: 'POST', body: JSON.stringify(input) });
export const getGoogleSettings = () => apiRequest<{ clientId: string }>('/auth/google/settings');
export const saveGoogleSettings = (clientId: string) => apiRequest<{ clientId: string }>('/auth/google/settings', { method: 'PUT', body: JSON.stringify({ clientId }) });
