import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui.js';
import { flushOutbox } from './checklistOffline.js';
import { ownOps, rejectedMessage, setRejected, subscribeOutbox } from './outbox.js';

const RETRY_MS = 15_000;
const read = () => ({ waiting: ownOps().length, rejected: rejectedMessage() });

/** Plan 28.11 (10): says what waits on the device and sends it by itself when the network is back. */
export function OutboxBanner() {
  const { t } = useTranslation();
  const [state, setState] = useState(read);
  useEffect(() => subscribeOutbox(() => setState(read())), []);
  useEffect(() => {
    if (state.waiting === 0) return undefined;
    const retry = () => { void flushOutbox(); };
    window.addEventListener('online', retry);
    const timer = window.setInterval(retry, RETRY_MS);
    return () => { window.removeEventListener('online', retry); window.clearInterval(timer); };
  }, [state.waiting]);
  if (state.waiting === 0 && !state.rejected) return null;
  // At the bottom, above the phone tab bar: the top is taken by the «no network» strip.
  return <div className="shell-offline" role="status" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center', top: 'auto', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 72px)', borderTop: '1px solid var(--color-warning)' }}>
    {state.waiting > 0 && <><span>{t('checklists.offline.waiting', { count: state.waiting })}</span>
      <Button type="button" size="sm" variant="secondary" style={{ minHeight: 44 }} onClick={() => void flushOutbox()}>{t('checklists.offline.sendNow')}</Button></>}
    {state.rejected && <><span>{t('checklists.offline.rejected', { message: state.rejected })}</span>
      <Button type="button" size="sm" variant="secondary" style={{ minHeight: 44 }} onClick={() => setRejected(null)}>{t('checklists.offline.ok')}</Button></>}
  </div>;
}
