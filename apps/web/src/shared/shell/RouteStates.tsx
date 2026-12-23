import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PageSkeleton } from '../ui.js';

const SLOW_AFTER_MS = 8000;

function RouteActions() {
  const { t } = useTranslation();
  return (
    <span className="ui-state__buttons">
      <button className="ds-button ds-button--primary ds-button--md" onClick={() => window.location.reload()} type="button">{t('shell.page.retry')}</button>
      <button className="ds-button ds-button--secondary ds-button--md" onClick={() => window.history.back()} type="button">{t('shell.page.back')}</button>
    </span>
  );
}

/** Instead of an empty screen while the page code loads: a placeholder that a screen reader announces; after 8 s it offers «Try again» and «Back». */
export function RouteLoading() {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="route-state" id="main-content" tabIndex={-1}>
      <PageSkeleton action={slow ? <RouteActions /> : undefined} message={slow ? t('shell.page.loadingSlow') : t('shell.page.loading')} />
    </main>
  );
}

/** The page failed to render: says so in the user's language, gives a request number for support and the two ways out. */
export function RouteErrorView({ requestId }: { requestId: string }) {
  const { t } = useTranslation();
  return (
    <main className="route-state" id="main-content" tabIndex={-1}>
      <section className="ui-state ui-state--error" role="alert">
        <h1>{t('shell.page.errorTitle')}</h1>
        <p>{t('shell.page.errorText')}</p>
        <p className="ui-state__code">{t('shell.page.requestId', { id: requestId })}</p>
        <div className="ui-state__action"><RouteActions /></div>
      </section>
    </main>
  );
}

/** Network lost: a thin strip over the page; it disappears by itself when the connection returns. */
export function OfflineStrip() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (online) return null;
  return <div className="shell-offline" role="status"><b>{t('shell.page.offlineTitle')}</b> {t('shell.page.offlineText')}</div>;
}
