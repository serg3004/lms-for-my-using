import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { useToast } from '../../shared/learning.js';
import { useSession } from '../../shared/session.js';
import type { OrgIndex } from './model.js';
import type { OrgScreen } from './orgContext.js';

/** What the tabs share: the chosen department, the windows asked for and the way a change is made. */
export function useOrgScreen(index: OrgIndex | null, refresh: () => Promise<unknown>) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const toast = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [newParent, setNewParent] = useState<{ parentId: string | null } | null>(null);
  const [transfer, setTransfer] = useState<{ userIds: string[]; into?: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const selectedId = selected && index?.byId.has(selected) ? selected : index?.children(null)[0]?.id ?? null;

  const act: OrgScreen['act'] = async (change, done) => {
    try {
      await change();
    } catch (error) {
      toast.show(error instanceof ApiClientError && error.status === 409 ? t('org.conflict') : t('org.error'), 'error');
      await refresh();
      return false;
    }
    if (done) toast.show(done);
    await refresh();
    setRevision((value) => value + 1);
    return true;
  };

  const screen: OrgScreen | null = index ? {
    index,
    organizationId: currentUser!.organizationId,
    selectedId,
    select: setSelected,
    openNewDepartment: (parentId) => setNewParent({ parentId }),
    openTransfer: (userIds, into) => setTransfer({ userIds: userIds ?? [], into }),
    act,
  } : null;

  return { screen, newParent, setNewParent, transfer, setTransfer, revision, toast };
}
