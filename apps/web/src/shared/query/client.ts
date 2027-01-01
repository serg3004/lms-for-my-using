import { useEffect } from 'react';
import { QueryClient } from '@tanstack/react-query';

import { ApiClientError } from '../apiClient.js';
import { useSession } from '../session.js';
import { SIGNED_OUT_EVENT } from '../signedOut.js';

/**
 * The cache of server answers (ADR_DATA_LOADING, 2027-01-01): a screen returned to shows what it had at once
 * and asks the server again in the background. Kept in memory only; nothing is written to the device.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      // One more try when the server or the network failed; a refusal (401, 403, 404, 422 and the like) is final.
      retry: (count, error) => count < 1 && !(error instanceof ApiClientError && error.status < 500),
    },
  },
});

export function dropCachedAnswers() {
  void queryClient.cancelQueries();
  queryClient.clear();
}

if (typeof window !== 'undefined') window.addEventListener(SIGNED_OUT_EVENT, dropCachedAnswers);

let seen = '';

export function queryScope(user: { organizationId: string; id: string; roles: readonly string[] } | null | undefined) {
  return user ? `${user.organizationId}:${user.id}:${[...user.roles].sort().join(',')}` : '';
}

/**
 * Whose answers are cached: organization, person and roles. It is the first part of every key, so another
 * identity never sees them; they are also dropped.
 */
export function useQueryScope() {
  const scope = queryScope(useSession().currentUser);
  useEffect(() => {
    if (seen && seen !== scope) dropCachedAnswers();
    seen = scope;
  }, [scope]);
  return scope;
}
