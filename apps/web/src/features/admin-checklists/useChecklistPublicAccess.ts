import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';

import { getChecklistPublicAccess, reissueChecklistPublicAccess, updateChecklistPublicAccess } from '../../shared/api/checklists.js';
import type { ChecklistPublicAccessState, ChecklistPublicAccessUpdate } from '../../shared/api/types.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';
import type { PendingPublicAccess } from './publicAccessTexts.js';
import { downloadQrPng, qrSvg } from './publicQr.js';

/** The path of the guest page (PR 467) the link and the QR code lead to. */
const publicLinkPath = (token: string) => `/c/${token}`;
const publicLink = (token: string) => `${window.location.origin}${publicLinkPath(token)}`;

/** The stored state of the entry and the operations on it; each operation is saved at once. */
function usePublicAccessState(checklistId: string, savedAccessMode: string, status: string, t: TFunction) {
  const [state, setState] = useState<ChecklistPublicAccessState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await getChecklistPublicAccess(checklistId));
      setLoadError(null);
    } catch (caught) {
      setLoadError(apiErrorText(caught, t('admin.checklists.publicAccess.loadError', 'Could not load the access by link.')));
    }
  }, [checklistId, t]);
  // A status or mode change (publishing, moving to draft) can switch the entry off on the server: read it again.
  useEffect(() => { void load(); }, [load, savedAccessMode, status]);

  async function apply(input: ChecklistPublicAccessUpdate) {
    setBusy(true);
    setError(null);
    try {
      setState(await updateChecklistPublicAccess(checklistId, { ...input, expectedChangedAt: state?.changedAt ?? null }));
    } catch (caught) {
      if (caught instanceof ApiClientError && caught.status === 409) {
        setError(t('admin.checklists.publicAccess.conflict', 'Another administrator changed this at the same time. The current state is shown; repeat your change if it is still needed.'));
        await load();
      } else {
        setError(apiErrorText(caught, t('admin.checklists.publicAccess.saveError', 'Could not save the access by link.')));
      }
    } finally {
      setBusy(false);
    }
  }

  async function reissue() {
    setBusy(true);
    setError(null);
    try {
      setState(await reissueChecklistPublicAccess(checklistId));
    } catch (caught) {
      setError(apiErrorText(caught, t('admin.checklists.publicAccess.reissueError', 'Could not reissue the link. The old link still works.')));
    } finally {
      setBusy(false);
    }
  }

  return { state, loadError, error, setError, busy, load, apply, reissue };
}

/** The link of an open entry with its QR code, copy and download. */
function usePublicLink(state: ChecklistPublicAccessState | null, title: string, setError: (error: string) => void, t: TFunction) {
  const [copied, setCopied] = useState(false);
  const token = state?.token ?? null;
  const link = token && state && state.access !== 'off' ? publicLink(token) : null;
  const qr = useMemo(() => (link ? qrSvg(link, { label: t('admin.checklists.publicAccess.qrLabel', 'QR code of the checklist link') }) : null), [link, t]);

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The field is selectable: the person can copy by hand.
      setCopied(false);
      document.getElementById('checklist-public-link')?.focus();
    }
  }

  async function savePng() {
    if (!link) return;
    try { await downloadQrPng(link, title); } catch { setError(t('admin.checklists.publicAccess.pngError', 'Could not create the PNG. Download the SVG instead.')); }
  }

  return { link, qr, copied, copyLink, savePng };
}

export function useChecklistPublicAccess(checklistId: string, title: string, savedAccessMode: string, status: string, t: TFunction) {
  const access = usePublicAccessState(checklistId, savedAccessMode, status, t);
  const [pending, setPending] = useState<PendingPublicAccess>(null);
  const link = usePublicLink(access.state, title, access.setError, t);

  async function confirmPending() {
    const action = pending;
    setPending(null);
    if (!action) return;
    if (action.kind === 'access') {
      await access.apply({ access: action.access });
      return;
    }
    await access.reissue();
  }

  return { ...access, ...link, pending, setPending, confirmPending };
}
