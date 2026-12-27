import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { startFreeChecklist } from '../../shared/api/checklists.js';
import { getMaterialDownloadUrl } from '../../shared/api/materials.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';

/** Opening what stands behind a workplace code: the check is started, a file is shown in its own tab. */
export function useOpenByCode() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(apiErrorText(caught, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function startChecklist(checklistId: string, token: string) {
    await run(async () => {
      const instance = await startFreeChecklist(checklistId, token);
      navigate(`/learn/checklists?open=${encodeURIComponent(instance.id)}`);
    }, t('admin.workplaces.landing.startError', 'Unable to start this checklist here. It may need an assignment.'));
  }

  // The tab is opened at once, before the answer: a browser blocks a window opened later.
  async function openMaterial(materialId: string) {
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    await run(async () => {
      try {
        const { url } = await getMaterialDownloadUrl(materialId);
        if (tab) tab.location.href = url; else window.location.assign(url);
      } catch (caught) {
        tab?.close();
        throw caught;
      }
    }, t('admin.workplaces.landing.materialError', 'Unable to open this material.'));
  }

  return { busy, error, startChecklist, openMaterial };
}
