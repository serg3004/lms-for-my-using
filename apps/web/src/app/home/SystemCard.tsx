import { useTranslation } from 'react-i18next';

import { getSystemStatus, type SystemCheckKey, type SystemStatus } from '../../shared/api/adminHome.js';
import { Button, StatusBadge } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

const NAMES: Record<SystemCheckKey, string> = { api: 'API', database: 'PostgreSQL', storage: 'File storage', mail: 'Mail', antivirus: 'Antivirus', jobs: 'Background jobs' };
const STATE_TEXT: Record<SystemStatus['checks'][number]['state'], string> = { ok: 'Works', warn: 'Has problems', error: 'Does not answer', off: 'Not connected' };

function time(value: string, lang: string) {
  return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

/** «Состояние системы»: six quick checks and a button that asks again. */
export function SystemCard({ lang }: { lang: string }) {
  const { t } = useTranslation();
  const { state, reload } = useAsyncData<SystemStatus>((signal) => getSystemStatus(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.home.system.error', 'Unable to check the system.'),
  });
  const data = state.status === 'loaded' ? state.data : null;
  return (
    <section aria-labelledby="hm-system" className="rp-panel">
      <div className="hm-head">
        <h2 id="hm-system">{t('admin.home.system.title', 'System state')}</h2>
        <Button onClick={() => { void reload(); }} size="sm" type="button" variant="secondary">{t('admin.home.system.check', 'Check')}</Button>
      </div>
      {state.status === 'loading' && <p className="hm-muted" role="status">{t('admin.home.system.checking', 'Checking...')}</p>}
      {(state.status === 'error' || state.status === 'unauthenticated') && <p className="hm-muted" role="alert">{state.message}</p>}
      {data && (
        <>
          <ul className="hm-system">
            {data.checks.map((check) => (
              <li key={check.key}>
                <span>{t(`admin.home.system.name.${check.key}`, NAMES[check.key])}</span>
                <StatusBadge tone={check.state === 'ok' ? 'success' : check.state === 'off' ? 'neutral' : 'danger'}>
                  {t(`admin.home.system.state.${check.state}`, STATE_TEXT[check.state])}
                </StatusBadge>
              </li>
            ))}
          </ul>
          <p className="hm-muted">{t('admin.home.system.checkedAt', 'Checked at {{time}}', { time: time(data.checkedAt, lang) })}</p>
        </>
      )}
    </section>
  );
}
