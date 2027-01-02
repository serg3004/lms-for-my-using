import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deleteWorkplace, workplaceLink, type Workplace } from '../../shared/api/workplaces.js';
import { downloadQrPng } from '../admin-checklists/publicQr.js';

/** Deleting a code (after the question) and saving its picture; a failure is told by `setNotice`. */
export function useWorkplaceActions(setNotice: (text: string | null) => void, refresh: () => Promise<void>) {
  const { t } = useTranslation();
  const [removing, setRemoving] = useState<Workplace | null>(null);

  async function remove() {
    if (!removing) return;
    try {
      await deleteWorkplace(removing.id);
      setRemoving(null);
      await refresh();
    } catch {
      setRemoving(null);
      setNotice(t('admin.workplaces.deleteError', 'Unable to delete the code.'));
    }
  }

  async function download(item: Workplace) {
    try {
      await downloadQrPng(workplaceLink(item.token), item.name);
      setNotice(null);
    } catch {
      setNotice(t('admin.workplaces.downloadError', 'Unable to create the picture.'));
    }
  }

  return { removing, setRemoving, remove, download };
}
