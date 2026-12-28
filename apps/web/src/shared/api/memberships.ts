import { apiRequest } from '../apiClient.js';

import type { MembershipSummary } from './types.js';

export function createMembership(payload: { organizationId: string; userId: string; role: MembershipSummary['role'] }) {
  return apiRequest<MembershipSummary>('/memberships', { method: 'POST', body: JSON.stringify(payload) });
}

export function listMemberships() {
  return apiRequest<MembershipSummary[]>('/memberships');
}
