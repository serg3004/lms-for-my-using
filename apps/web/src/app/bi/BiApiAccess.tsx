import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { disableBiAccess, enableBiAccess, getBiAccess, type BiAccess, type BiDatasetKey } from '../../shared/api/adminHome.js';
import { formatNullableDate } from '../../shared/formatDate.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

const DATASETS: readonly BiDatasetKey[] = ['learning', 'checks', 'structure', 'summary'];
const API_PATH = '/api/v1/bi/export';

/** The state of the key: what the server says, what is being changed, the key shown once. */
function useBiKey() {
  const { t } = useTranslation();
  const { state, refresh } = useAsyncData<BiAccess>((signal) => getBiAccess(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.bi.access.loadError', 'Unable to read the state of the key.'),
  });
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function toggle(on: boolean) {
    setBusy(true);
    setPending(on);
    setMessage(null);
    try {
      if (on) setKey((await enableBiAccess()).key);
      else { await disableBiAccess(); setKey(null); }
      await refresh();
    } catch {
      setMessage(t('admin.bi.access.error', 'Unable to change the access. Try again later.'));
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  return { state, key, busy, pending, message, setMessage, toggle, access: state.status === 'loaded' ? state.data : null };
}

/** The line under the switch: how the key ends, when it was used, how to call the export. */
function KeyFacts({ access }: { access: BiAccess }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  return (
    <>
      <p className="hm-muted">
        {t('admin.bi.access.state', 'The key ends with …{{hint}}.', { hint: access.hint ?? '' })}{' '}
        {access.lastUsedAt ? t('admin.bi.access.used', 'Last used: {{date}}.', { date: formatNullableDate(access.lastUsedAt, '—', lang) }) : t('admin.bi.access.unused', 'It has not been used yet.')}
      </p>
      <p className="hm-muted">
        {t('admin.bi.access.usage', 'Send the header Authorization: Bearer <key> to')}{' '}
        <code>{`${window.location.origin}${API_PATH}/learning?format=csv`}</code>
        {' '}({DATASETS.join(', ')}; format=json|csv)
      </p>
    </>
  );
}

/** The key of a BI tool: a switch that makes or removes the read-only key, shown once, with its address. */
export function BiApiAccess() {
  const { t } = useTranslation();
  const { state, key, busy, pending, message, setMessage, toggle, access } = useBiKey();
  const field = useRef<HTMLInputElement>(null);

  function copy() {
    field.current?.select();
    void navigator.clipboard?.writeText(key ?? '').then(() => setMessage(t('admin.bi.access.copied', 'The key is copied.'))).catch(() => undefined);
  }

  return (
    <div className="bi-access">
      <label className="bi-sw">
        <input checked={pending ?? access?.enabled ?? false} disabled={busy || !access} onChange={(event) => { void toggle(event.target.checked); }} role="switch" type="checkbox" />
        <i aria-hidden="true" />
        <span>
          <b>{t('admin.bi.access.switch', 'Access by API')}</b>
          <small>{t('admin.bi.access.hint', 'The key is made when you turn it on. The token is read-only.')}</small>
        </span>
      </label>
      {state.status === 'error' && <p role="alert">{state.message}</p>}
      {key && (
        <div className="bi-key" role="status">
          <p><b>{t('admin.bi.access.once', 'Copy the key now: it is shown only once.')}</b></p>
          <input aria-label={t('admin.bi.access.keyLabel', 'Key')} className="bi-key__field" onFocus={(event) => event.currentTarget.select()} readOnly ref={field} value={key} />
          <Button onClick={copy} size="sm" type="button" variant="secondary">{t('admin.bi.access.copy', 'Copy')}</Button>
        </div>
      )}
      {access?.enabled && <KeyFacts access={access} />}
      {message && <p className="hm-muted" role="status">{message}</p>}
    </div>
  );
}
