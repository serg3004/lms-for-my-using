import { useTranslation } from 'react-i18next';

import { closeViewAs } from '../../shared/api/viewAsApi.js';
import { useOptionalSession } from '../../shared/session.js';

/** Stage 27.7: the strip above every screen while an administrator looks at a colleague's screens (view only). */
export function ViewAsBanner() {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const user = session?.currentUser;
  if (!user?.viewAs) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
  return (
    <div className="view-as-banner" role="status">
      <span>{t('viewAs.banner', { name })}</span>
      <button className="ds-button ds-button--secondary ds-button--sm" onClick={() => void closeViewAs()} type="button">{t('viewAs.exit')}</button>
    </div>
  );
}
