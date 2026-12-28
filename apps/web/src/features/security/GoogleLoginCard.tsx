import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getGoogleSettings, saveGoogleSettings } from '../../shared/api/googleLogin.js';
import { AdminCard, FormField } from '../../shared/adminPage.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { googleRedirectUri } from '../google-login/googleRedirect.js';

type State = 'loading' | 'ready' | 'saving' | 'saved' | 'loadError' | 'saveError' | 'badId';

/** Stage 28.10: «Sign in with Google» is on when the organization's own client ID is entered here. */
export function GoogleLoginCard() {
  const { t } = useTranslation();
  const [clientId, setClientId] = useState('');
  const [state, setState] = useState<State>('loading');
  useEffect(() => {
    getGoogleSettings().then((value) => { setClientId(value?.clientId ?? ''); setState('ready'); }).catch(() => setState('loadError'));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setState('saving');
    try {
      setClientId((await saveGoogleSettings(clientId.trim())).clientId);
      setState('saved');
    } catch (error) {
      setState(error instanceof ApiClientError && error.status === 400 ? 'badId' : 'saveError');
    }
  }

  return (
    <AdminCard>
      <form className="admin-form" onSubmit={(event) => void save(event)}>
        <h2>{t('googleLogin.title')}</h2>
        <p>{t('googleLogin.hint')}</p>
        <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
          <li>{t('googleLogin.step1')} <a href="https://console.cloud.google.com/apis/credentials" rel="noreferrer" target="_blank">console.cloud.google.com</a></li>
          <li>{t('googleLogin.step2')}</li>
          <li>{t('googleLogin.step3')} <code style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{googleRedirectUri()}</code></li>
          <li>{t('googleLogin.step4')}</li>
        </ol>
        {state === 'loadError' ? <p className="admin-form__error" role="alert">{t('googleLogin.loadError')}</p> : null}
        <FormField id="google-client-id" label={t('googleLogin.clientId')} hint={t('googleLogin.clientIdHint')}>
          <input autoComplete="off" id="google-client-id" maxLength={200} onChange={(event) => { setClientId(event.target.value); setState('ready'); }} placeholder="…apps.googleusercontent.com" spellCheck={false} value={clientId} />
        </FormField>
        {state === 'saved' ? <p role="status">{t(clientId ? 'googleLogin.on' : 'googleLogin.off')}</p> : null}
        {state === 'badId' || state === 'saveError' ? <p className="admin-form__error" role="alert">{t(state === 'badId' ? 'googleLogin.badId' : 'googleLogin.saveError')}</p> : null}
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--primary" disabled={state === 'saving' || state === 'loading' || state === 'loadError'} type="submit">{t('common.save')}</button>
        </div>
      </form>
    </AdminCard>
  );
}
