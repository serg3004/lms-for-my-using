import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDepartment, type Department } from '../../shared/api/departments.js';
import { listDepartmentUsers } from '../../shared/api/department-memberships.js';
import { listPositions, type Position } from '../../shared/api/positions.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

const SEARCH_DEBOUNCE_MS = 300;
export const PAGE_SIZE = 20;

/** The page number and the search box of the table; a new search starts from the first page. */
function useTableQuery() {
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);
  return { page, setPage, searchTerm, setSearchTerm, debouncedSearch };
}

/** The department, the shown page of its people, everybody in it and the positions to choose from. */
export function useDepartmentData(departmentId: string) {
  const { t } = useTranslation();
  const query = useTableQuery();
  const { page, debouncedSearch } = query;
  const expired = t('admin.departmentUsers.sessionExpired', 'Your session expired. Sign in again.');
  const { state: departmentState } = useAsyncData<Department>(
    () => getDepartment(departmentId),
    [departmentId],
    { unauthenticated: expired, error: t('admin.departmentUsers.loadError', 'Unable to load the department.') },
  );
  const { state: usersState, reload } = useAsyncData(
    () => listDepartmentUsers(departmentId, { page, pageSize: PAGE_SIZE, search: debouncedSearch || undefined }),
    [departmentId, page, debouncedSearch],
    { unauthenticated: expired, error: t('admin.departmentUsers.loadError', 'Unable to load users.') },
  );
  // Unpaginated (up to the API's own pageSize cap), unfiltered-by-search fetch used only to
  // exclude every current member from the add-membership picker -- `rows` is just the current
  // page of the (possibly search-filtered) table above, so using it alone would let an admin
  // pick an existing member who simply isn't on the visible page, always ending in a 409.
  const { state: allMembersState, reload: reloadAllMembers } = useAsyncData(
    () => listDepartmentUsers(departmentId, { pageSize: 200 }),
    [departmentId],
    { unauthenticated: '', error: '' },
  );
  // Capped at the API's own pageSize; only active positions are offered, since assigning an
  // archived one is rejected server-side for any new current relation.
  const { state: positionsState } = useAsyncData<Position[]>(
    () => listPositions({ status: 'active', pageSize: 200 }).then((res) => res.items),
    [],
    { unauthenticated: '', error: '' },
  );
  return {
    ...query, departmentState, usersState, allMembersState,
    positions: positionsState.status === 'loaded' ? positionsState.data : [],
    refresh: () => Promise.all([reload(), reloadAllMembers()]),
  };
}
