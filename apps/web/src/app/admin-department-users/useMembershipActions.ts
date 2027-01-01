import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError } from '../../shared/apiClient.js';
import { closeDepartmentMembership, createDepartmentMembership } from '../../shared/api/department-memberships.js';
import { listUsers } from '../../shared/api/users.js';
import { resolveMembershipErrorMessage } from './model.js';
import { useRemoteSearch } from './useRemoteSearch.js';

export type SavingState = { status: 'idle' | 'saving' | 'error'; message?: string };

// status: 'active' is applied server-side (not by filtering the page afterwards) --
// filtering after the fact could silently drop valid active candidates whenever an
// inactive user's row happens to land inside the first pageSize results.
const searchActiveUsers = (term: string) => listUsers({ search: term, pageSize: 20, status: 'active' });

/** «Add additional membership»: the chosen person and what came of adding them. */
export function useAddMembership(departmentId: string, organizationId: string | undefined, refresh: () => Promise<unknown>) {
  const { t } = useTranslation();
  const [userId, setUserId] = useState('');
  const [primary, setPrimary] = useState(false);
  const [positionId, setPositionId] = useState('');
  const [search, setSearchTerm] = useRemoteSearch(searchActiveUsers);
  const [state, setState] = useState<SavingState>({ status: 'idle' });
  async function add() {
    if (!userId || !organizationId) return;
    setState({ status: 'saving' });
    try {
      await createDepartmentMembership({ organizationId, departmentId, userId, isPrimary: primary, positionId: positionId || undefined });
      setUserId('');
      setPrimary(false);
      setPositionId('');
      setSearchTerm('');
      await refresh();
      setState({ status: 'idle' });
    } catch (error) {
      const status = error instanceof ApiClientError ? error.status : undefined;
      setState({
        status: 'error',
        message: resolveMembershipErrorMessage(
          status,
          t('admin.departmentUsers.addConflict', 'This user already has a current membership here, or already has a primary department.'),
          t('admin.departmentUsers.addError', 'Unable to add the membership.'),
        ),
      });
    }
  }
  return { userId, setUserId, primary, setPrimary, positionId, setPositionId, search, setSearchTerm, state, add };
}

/** Ending an additional membership. */
export function useCloseMembership(refresh: () => Promise<unknown>) {
  const { t } = useTranslation();
  const [state, setState] = useState<SavingState>({ status: 'idle' });
  async function close(membershipId: string) {
    setState({ status: 'saving' });
    try {
      await closeDepartmentMembership(membershipId);
      await refresh();
      setState({ status: 'idle' });
    } catch {
      setState({ status: 'error', message: t('admin.departmentUsers.closeError', 'Unable to close the membership.') });
    }
  }
  return { state, close };
}
