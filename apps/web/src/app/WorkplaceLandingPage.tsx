import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { openLabel, kindLabel } from '../features/workplaces/WorkplaceDialogs.js';
import { startFreeChecklist } from '../shared/api/checklists.js';
import { resolveWorkplace, type ResolvedWorkplace } from '../shared/api/workplaces.js';
import { ApiClientError } from '../shared/apiClient.js';
import { apiErrorText } from '../shared/apiValidationMessage.js';
import { Button } from '../shared/ui.js';

type State = { step: 'loading' } | { step: 'notFound' } | { step: 'error' } | { step: 'ready'; place: ResolvedWorkplace };

/**
 * Stage 27.18: `/w/:token`, the page a workplace QR code opens. The route is a protected one, so a person who is not signed in
 * is sent to the login and brought back here. Then the code is read and one button opens what the workplace stands for.
 */
export function WorkplaceLandingPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ step: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ step: 'loading' });
    resolveWorkplace(token, controller.signal)
      .then((place) => setState({ step: 'ready', place }))
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setState({ step: caught instanceof ApiClientError && caught.status === 404 ? 'notFound' : 'error' });
      });
    return () => controller.abort();
  }, [token]);

  async function open(place: ResolvedWorkplace) {
    if (place.kind === 'course') { navigate(`/learn/courses/${encodeURIComponent(place.targetId)}`); return; }
    if (place.kind === 'longread') { navigate(`/learn/longreads/${encodeURIComponent(place.targetId)}`); return; }
    setBusy(true);
    setError(null);
    try {
      const instance = await startFreeChecklist(place.targetId);
      navigate(`/learn/checklists?open=${encodeURIComponent(instance.id)}`);
    } catch (caught) {
      setError(apiErrorText(caught, t('admin.workplaces.landing.startError', 'Unable to start this checklist here. It may need an assignment.')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page" id="main-content" tabIndex={-1}>
      <section className="login-side" style={{ width: '100%' }}>
        <div className="login-card" style={{ maxWidth: '28rem' }}>
          <header className="login-header"><h1 style={{ fontSize: '1.5rem', margin: 0 }}>{t('admin.workplaces.landing.title', 'Workplace')}</h1></header>
          {state.step === 'loading' ? <p role="status">{t('admin.workplaces.landing.loading', 'Reading the code...')}</p> : null}
          {state.step === 'notFound' ? <p role="alert">{t('admin.workplaces.landing.notFound', 'This code does not work: it was deleted, or it belongs to another organization.')}</p> : null}
          {state.step === 'error' ? <p role="alert">{t('admin.workplaces.landing.error', 'Unable to read the code. Try again.')}</p> : null}
          {state.step === 'ready' ? (
            <div className="wp-land">
              <small>{state.place.departmentName ?? ''}</small>
              <h2>{state.place.name}</h2>
              <span className="hm-muted">{kindLabel(t, state.place.kind)}</span>
              <h3>{state.place.targetTitle}</h3>
              {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
              <Button aria-busy={busy || undefined} disabled={busy} onClick={() => { void open(state.place); }} type="button">{openLabel(t, state.place.kind)}</Button>
              <Link to="/">{t('admin.workplaces.landing.home', 'To the home page')}</Link>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
