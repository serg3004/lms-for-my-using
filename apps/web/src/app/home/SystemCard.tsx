import { useTranslation } from 'react-i18next';

import { getSystemStatus, type SystemCheckKey, type SystemStatus } from '../../shared/api/adminHome.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

const NAMES: Record<SystemCheckKey, string> = { api: 'API', database: 'PostgreSQL', storage: 'File storage', mail: 'Mail', antivirus: 'Antivirus', jobs: 'Background jobs' };
const STATE_TEXT: Record<SystemStatus['checks'][number]['state'], string> = { ok: 'Works', warn: 'Has problems', error: 'Does not answer', off: 'Not connected' };

function time(value: string, lang: string) {
  return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

/** «Состояние системы»: six quick checks (a green dot, an amber one for a problem) and a button that asks again. */
export function SystemCard({ lang }: { lang: string }) {
  const { t } = useTranslation();
  const { state, reload } = useAsyncData<SystemStatus>((signal) => getSystemStatus(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.home.system.error', 'Unable to check the system.'),
  });
  const data = state.status === 'loaded' ? state.data : null;
  return (
    <section aria-labelledby="hm-system" className="hd-card">
      <div className="hd-card__head">
        <div>
          <h2 className="hd-card__title" id="hm-system">{t('admin.home.system.title', 'System state')}</h2>
          <small>{data ? t('admin.home.system.checkedAt', 'Checked at {{time}}', { time: time(data.checkedAt, lang) }) : t('admin.home.system.checking', 'Checking...')}</small>
        </div>
        <span className="hd-spacer" />
        <Button onClick={() => { void reload(); }} size="sm" type="button" variant="ghost"><LineIcon name="refresh" size={16} />{t('admin.home.system.check', 'Check')}</Button>
      </div>
      {(state.status === 'error' || state.status === 'unauthenticated') && <p className="hd-empty" role="alert">{state.message}</p>}
      {data && (
        <div className="hd-system">
          {data.checks.map((check) => (
            <div className="hd-system__row" key={check.key}>
              <i aria-hidden="true" className={`hd-dot${check.state === 'ok' ? '' : ' hd-dot--warn'}`} />
              <span>{t(`admin.home.system.name.${check.key}`, NAMES[check.key])}</span>
              <small>{t(`admin.home.system.state.${check.state}`, STATE_TEXT[check.state])}{check.ms ? ` · ${check.ms} ${t('admin.home.system.ms')}` : ''}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
