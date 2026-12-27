import { apiRequest } from '../apiClient.js';

export type SelfCheckPlaceRules = { policy: 'off' | 'optional' | 'required'; requirePhoto: boolean; place: 'captured' | 'denied' | 'unavailable' | null };

const placePath = (instanceId: string) => `/checklist-instances/${encodeURIComponent(instanceId)}/place`;

export const getSelfCheckPlaceRules = (instanceId: string) => apiRequest<SelfCheckPlaceRules>(placePath(instanceId));

export const saveSelfCheckPlace = (instanceId: string, input: { status: 'captured' | 'denied' | 'unavailable'; latitude?: number; longitude?: number; accuracyMeters?: number }) =>
  apiRequest<{ place: string }>(placePath(instanceId), { method: 'POST', body: JSON.stringify(input) });
