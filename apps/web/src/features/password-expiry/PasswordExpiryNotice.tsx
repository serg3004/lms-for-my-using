import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { useOptionalSession } from '../../shared/session.js';

/** From how many days before the end of the term the warning is shown. */
export const PASSWORD_WARNING_DAYS = 14;

const HIDDEN = 'lms.passwordExpiryHidden';
const hidden = () => { try { return window.sessionStorage.getItem(HIDDEN) === '1'; } catch { return false; } };

/** Stage 28.10: the strip above every screen: the password of the signed-in person expires soon. */
export function PasswordExpiryNotice() {
  const { t } = useTranslation();
  const user = useOptionalSession()?.currentUser;
  const own = user && !user.viewAs && !user.kiosk && !user.inspector ? user.id : null;
  const [daysLeft, setDaysLeft] = useState<number | null>(null);
  const [closed, setClosed] = useState(hidden);
  useEffect(() => {
    setDaysLeft(null);
    if (!own) return undefined;
    let alive = true;
    apiRequest<{ daysLeft: number | null }>('/auth/password-expiry')
      .then((answer) => { if (alive) setDaysLeft(answer?.daysLeft ?? null); })
      .catch(() => { /* a warning that cannot be read is not shown */ });
    return () => { alive = false; };
  }, [own]);
  if (closed || daysLeft === null || daysLeft > PASSWORD_WARNING_DAYS) return null;
  function close() {
    try { window.sessionStorage.setItem(HIDDEN, '1'); } catch { /* hidden until the page is reloaded */ }
    setClosed(true);
  }
  return (
    <div className="view-as-banner" role="status">
      <span>{daysLeft === 0 ? t('passwordExpiry.today') : t('passwordExpiry.soon', { count: daysLeft })}</span>
      <a className="ds-button ds-button--secondary ds-button--sm" href="/profile">{t('passwordExpiry.change')}</a>
      <button className="ds-button ds-button--secondary ds-button--sm" onClick={close} type="button">{t('passwordExpiry.close')}</button>
    </div>
  );
}
