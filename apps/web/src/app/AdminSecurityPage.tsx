import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { LoginProtectionCard } from '../shared/LoginProtectionCard.js';
import { BadgePolicyCard } from '../shared/BadgePolicyCard.js';
import { VoicePolicyCard } from '../shared/VoicePolicyCard.js';
import { EmployeeCardPolicyCard } from '../shared/EmployeeCardPolicyCard.js';
import { InspectorsCard } from '../shared/InspectorsCard.js';
import { QrLoginPolicyCard } from '../shared/QrLoginPolicyCard.js';
import { MyDevicesCard } from '../shared/MyDevicesCard.js';
import { ChangePasswordForm } from '../shared/ChangePasswordForm.js';
import { AdminCard } from '../shared/adminPage.js';
import { revokeAllSessions } from '../shared/api/security.js';
import { useSession } from '../shared/session.js';
import { ConfirmDialog } from '../shared/ui.js';
import { LoginJournalCard } from '../features/security/LoginJournalCard.js';
import { SecuritySignInCard } from '../features/security/SecuritySignInCard.js';
import { TwoFactorCard } from '../features/two-factor/TwoFactorCard.js';

/** Stage 27.19: the sign-in rules and the journal of the organization, with «end all sessions»; the personal and the specialised settings follow below. */
export function AdminSecurityPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  // Each of the two cards that share the lock limit reloads when the other one saves, never when it saves itself.
  const [signInKey, setSignInKey] = useState(0);
  const [lockKey, setLockKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('security.navTitle'), href: '/admin/security', isCurrent: true },
  ];

  async function endAll() {
    if (!currentUser) return;
    setBusy(true);
    try {
      const result = await revokeAllSessions(currentUser.organizationId);
      setNotice({ ok: true, text: t('securityPage.endedAll', { n: result.revoked }) });
    } catch {
      setNotice({ ok: false, text: t('securityPage.endAllError') });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const organizationId = currentUser?.organizationId;
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <AdminPageHeader
        action={<button className="admin-btn admin-btn--secondary" onClick={() => setConfirming(true)} type="button">{t('securityPage.endAll')}</button>}
        eyebrow={t('security.eyebrow')}
        subtitle={t('security.subtitle')}
        title={t('security.title')}
      />
      {notice ? <p className={notice.ok ? 'rp-note rp-note--ok' : 'rp-note rp-note--error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p> : null}
      {organizationId ? (
        <div className="sec-grid">
          <SecuritySignInCard key={`in-${signInKey}`} onSaved={() => setLockKey((value) => value + 1)} organizationId={organizationId} />
          <LoginJournalCard organizationId={organizationId} />
        </div>
      ) : null}
      {organizationId ? <LoginProtectionCard key={`lock-${lockKey}`} onSaved={() => setSignInKey((value) => value + 1)} organizationId={organizationId} /> : null}
      {organizationId ? <QrLoginPolicyCard organizationId={organizationId} /> : null}
      {organizationId ? <BadgePolicyCard organizationId={organizationId} /> : null}
      {organizationId ? <VoicePolicyCard organizationId={organizationId} /> : null}
      {organizationId ? <EmployeeCardPolicyCard organizationId={organizationId} /> : null}
      <InspectorsCard />
      <AdminCard>
        <ChangePasswordForm className="admin-form" />
      </AdminCard>
      <AdminCard>
        <TwoFactorCard className="admin-form" />
      </AdminCard>
      <AdminCard>
        <MyDevicesCard className="admin-form" />
      </AdminCard>
      <ConfirmDialog
        busy={busy}
        cancelLabel={t('securityPage.cancel')}
        confirmLabel={t('securityPage.endAllConfirm')}
        danger
        message={t('securityPage.endAllMessage')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void endAll()}
        open={confirming}
        title={t('securityPage.endAllTitle')}
      />
    </AdminPageLayout>
  );
}
