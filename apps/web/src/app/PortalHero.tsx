import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AccountDialog } from '../shared/accountDialog.js';
import { LineIcon } from '../shared/lineIcons.js';
import { logout } from '../shared/logout.js';
import { useSession } from '../shared/session.js';
import { Avatar } from '../shared/ui.js';

/** Plan 28.12: the greeting of «Мой портал» with «Сменить роль» (not for a session opened by a badge). */
export function PortalHero({ firstName, lastName }: { firstName: string; lastName: string }) {
  const { t } = useTranslation();
  const { currentUser, clearSession } = useSession();
  const [switching, setSwitching] = useState(false);

  async function signOut() {
    await logout().catch(() => undefined);
    clearSession();
    window.location.href = '/login';
  }

  return (
    <section
      aria-label={t('portal.home.role')}
      style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: 20, borderRadius: 18, color: '#fff', background: 'linear-gradient(135deg, #4f46e5, #7c3aed)', marginBottom: 16 }}
    >
      <Avatar decorative firstName={firstName} lastName={lastName || undefined} size="md" />
      <div style={{ flex: 1, minWidth: 180 }}>
        <div style={{ fontSize: 12 }}>{t('portal.home.hello')}</div>
        <h1 style={{ margin: '2px 0', fontSize: 22, color: '#fff' }}>{[firstName, lastName].filter(Boolean).join(' ')}</h1>
        <div style={{ fontSize: 13 }}>{t('portal.home.role')}</div>
      </div>
      {currentUser?.kiosk ? null : (
        <button
          onClick={() => setSwitching(true)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 16px', borderRadius: 12, border: '1px solid rgba(255,255,255,.4)', background: 'rgba(255,255,255,.18)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          type="button"
        >
          <LineIcon name="users" size={16} />
          {t('portal.home.switchRole')}
        </button>
      )}
      {switching ? <AccountDialog onClose={() => setSwitching(false)} onLogout={() => { void signOut(); }} settingsHref="/profile" /> : null}
    </section>
  );
}
