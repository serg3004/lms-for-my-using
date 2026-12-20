import { useEffect, useState } from 'react';

import { apiRequest } from '../../shared/apiClient.js';
import type { PaginatedResponse } from '../../shared/api/types.js';

export type UserCounts = { all: number; active: number; invited: number; suspended: number };

/** Stage 27: the numbers of the cards above the people list (one light request per status). */
export function useUserCounts(refreshKey: unknown): UserCounts | null {
  const [counts, setCounts] = useState<UserCounts | null>(null);
  useEffect(() => {
    let alive = true;
    const total = (status?: string) => apiRequest<PaginatedResponse<unknown>>(`/users?page=1&pageSize=1${status ? `&status=${status}` : ''}`).then((result) => result.total);
    void Promise.all([total(), total('active'), total('invited'), total('suspended')])
      .then(([all, active, invited, suspended]) => { if (alive) setCounts({ all, active, invited, suspended }); })
      .catch(() => { /* the cards just stay out */ });
    return () => { alive = false; };
  }, [refreshKey]);
  return counts;
}
