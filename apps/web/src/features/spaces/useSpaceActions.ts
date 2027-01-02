import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { archiveSpace, restoreSpace, switchSpace, type Space } from '../../shared/api/accounts.js';
import { isAddressRefused } from '../../shared/apiErrorFeedback.js';

/** Entering, archiving and restoring a space; a failure is told by `setNotice`. */
export function useSpaceActions(setNotice: (text: string | null) => void, refresh: () => Promise<void>) {
  const { t } = useTranslation();
  const [archiving, setArchiving] = useState<Space | null>(null);
  const [entering, setEntering] = useState<string | null>(null);

  async function enter(space: Space) {
    setEntering(space.id);
    setNotice(null);
    try {
      await switchSpace(space.id);
      window.location.assign('/admin');
    } catch (error) {
      setEntering(null);
      setNotice(t(isAddressRefused(error) ? 'securityPage.ipNotAllowed' : 'spaces.switchError'));
    }
  }

  async function archive() {
    if (!archiving) return;
    const target = archiving;
    setArchiving(null);
    try {
      await archiveSpace(target.id);
      setNotice(null);
      await refresh();
    } catch {
      setNotice(t('spaces.archiveError'));
    }
  }

  async function restore(space: Space) {
    try {
      await restoreSpace(space.id);
      setNotice(null);
      await refresh();
    } catch {
      setNotice(t('spaces.restoreError'));
    }
  }

  return { archiving, setArchiving, entering, enter, archive, restore };
}
