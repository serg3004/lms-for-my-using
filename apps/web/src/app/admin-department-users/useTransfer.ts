import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError } from '../../shared/apiClient.js';
import { listDepartments } from '../../shared/api/departments.js';
import { bulkTransferDepartmentUsers, transferUserDepartment } from '../../shared/api/department-memberships.js';
import { resolveMembershipErrorMessage } from './model.js';
import type { SavingState } from './useMembershipActions.js';
import { useRemoteSearch } from './useRemoteSearch.js';

// Both single and bulk transfer reject an archived target department with a 409, so
// offering one here (DepartmentsService.listDepartments applies no default status
// filter) would let a user pick an option that always fails to confirm.
const searchActiveDepartments = (term: string) => listDepartments({ search: term, pageSize: 20, status: 'active' });

/** The transfer window: who moves, where to and with which position. */
export function useTransfer(onDone: () => Promise<unknown>) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [userIds, setUserIds] = useState<string[] | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [positionId, setPositionId] = useState('');
  const [search, setSearchTerm] = useRemoteSearch(searchActiveDepartments);
  const [state, setState] = useState<SavingState>({ status: 'idle' });
  useEffect(() => {
    if (userIds !== null) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [userIds]);
  function open(ids: string[]) {
    setUserIds(ids);
    setTargetId(null);
    setPositionId('');
    setSearchTerm('');
    setState({ status: 'idle' });
  }
  async function confirm() {
    if (!userIds || !targetId) return;
    setState({ status: 'saving' });
    try {
      if (userIds.length === 1) await transferUserDepartment(userIds[0]!, targetId, positionId || undefined);
      else await bulkTransferDepartmentUsers(targetId, userIds, positionId || undefined);
      setUserIds(null);
      await onDone();
    } catch (error) {
      const status = error instanceof ApiClientError ? error.status : undefined;
      setState({
        status: 'error',
        message: resolveMembershipErrorMessage(
          status,
          t('admin.departmentUsers.transferConflict', 'One or more users cannot be transferred there.'),
          t('admin.departmentUsers.transferError', 'Unable to transfer.'),
        ),
      });
    }
  }
  return { dialogRef, userIds, setUserIds, targetId, setTargetId, positionId, setPositionId, search, setSearchTerm, state, open, confirm };
}
