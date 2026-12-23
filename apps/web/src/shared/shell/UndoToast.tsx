import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { currentUndo, dismissUndo, subscribeUndo } from './undo.js';

const SHOW_MS = 8000;

/** One toast for the whole app: shows the last offered undo for 8 seconds. */
export function UndoToast() {
  const { t } = useTranslation();
  const offer = useSyncExternalStore(subscribeUndo, currentUndo, currentUndo);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!offer) return undefined;
    setNote(null);
    const timer = window.setTimeout(() => dismissUndo(offer.id), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [offer]);

  useEffect(() => {
    if (!note) return undefined;
    const timer = window.setTimeout(() => setNote(null), 4000);
    return () => window.clearTimeout(timer);
  }, [note]);

  async function undo() {
    if (!offer || busy) return;
    setBusy(true);
    try {
      await offer.undo();
      dismissUndo(offer.id);
      setNote(t('shell.undo.restored'));
    } catch {
      dismissUndo(offer.id);
      setNote(t('shell.undo.failed'));
    } finally {
      setBusy(false);
    }
  }

  if (!offer && !note) return null;
  return (
    <aside aria-live="polite" className="shell-undo" role="status">
      <span>{offer ? offer.message : note}</span>
      {offer ? <button className="shell-undo__btn" disabled={busy} onClick={() => { void undo(); }} type="button">{t('shell.undo.action')}</button> : null}
    </aside>
  );
}
