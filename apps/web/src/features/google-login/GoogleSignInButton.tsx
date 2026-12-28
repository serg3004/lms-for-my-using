import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getGoogleClient } from '../../shared/api/googleLogin.js';
import { startGoogleSignIn } from './googleRedirect.js';

/** Shown once the organization on the sign-in form is one that turned Google sign-in on. */
export function GoogleSignInButton({ organization }: { organization: string }) {
  const { t } = useTranslation();
  const [found, setFound] = useState<{ organization: string; clientId: string } | null>(null);
  const name = organization.trim();
  useEffect(() => {
    if (!name) return;
    let alive = true;
    // The organization is typed letter by letter, so the question waits for a pause.
    const timer = setTimeout(() => {
      getGoogleClient(name).then((answer) => { if (alive) setFound(answer?.clientId ? { organization: name, clientId: answer.clientId } : null); }).catch(() => undefined);
    }, 500);
    return () => { alive = false; clearTimeout(timer); };
  }, [name]);
  if (!found || found.organization !== name) return null;
  return (
    <button className="admin-btn admin-btn--secondary" onClick={() => startGoogleSignIn(found.clientId, name)} style={{ width: '100%', justifyContent: 'center', minHeight: 44 }} type="button">
      {t('googleLogin.button')}
    </button>
  );
}
