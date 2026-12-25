import { useEffect, useState } from 'react';

import { apiRequest } from '../../shared/apiClient.js';
import { listDepartments } from '../../shared/api/departments.js';

export type FilterOption = { id: string; name: string; child: boolean };

/** Stage 28.4: the departments (children marked) and the groups offered by the selects of the people list; a failure leaves the list empty. */
export function useUserFilterOptions(enabled: boolean) {
  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [groups, setGroups] = useState<FilterOption[]>([]);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    void listDepartments({ pageSize: 200, status: 'active' })
      .then((result) => { if (active) setDepartments(result.items.map((item) => ({ id: item.id, name: item.name, child: item.parentId !== null }))); })
      .catch(() => undefined);
    void apiRequest<Array<{ id: string; name: string }>>('/groups')
      .then((items) => { if (active) setGroups(items.map((item) => ({ id: item.id, name: item.name, child: false }))); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [enabled]);
  return { departments, groups };
}
