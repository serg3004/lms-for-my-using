import { useTranslation } from 'react-i18next';

import { Checker, Strength } from '../features/security/PasswordPanels.js';
import { RECOMMENDED } from '../features/security/passwordPolicyLogic.js';
import { PolicyCards } from '../features/security/PolicyCards.js';
import { usePolicyForm } from '../features/security/usePolicyForm.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { LineIcon } from '../shared/lineIcons.js';
import { SaveBar } from '../shared/settingsParts.js';

/** Stage 27.19: the password policy on one screen: composition, term, lock, idle logout, two-step sign-in by role, and a live check. */
export function AdminPasswordPolicyPage() {
  const { t } = useTranslation();
  const { loaded, form, setForm, state, message, setMessage, dirty, patch, save } = usePolicyForm();

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('passwordPolicy.navTitle'), href: '/admin/password-policy', isCurrent: true },
  ];

  const header = (
    <AdminPageHeader
      primary={<button className="admin-btn admin-btn--secondary" disabled={!form} onClick={() => { patch({ ...RECOMMENDED }); setMessage({ tone: 'info', text: t('passwordPolicy.recommendedApplied') }); }} type="button"><LineIcon name="shield" />{t('passwordPolicy.recommended')}</button>}
      eyebrow={t('passwordPolicy.eyebrow')}
      subtitle={t('passwordPolicy.subtitle')}
      title={t('passwordPolicy.title')}
    />
  );

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="pp-page">
      {header}
      {state === 'loading' ? <p role="status">{t('security.loading')}</p> : null}
      {state === 'loadError' ? <p className="rp-note rp-note--error" role="alert">{t('passwordPolicy.loadError')}</p> : null}
      {form ? (
        <>
          <div className="pp-grid">
            <div className="pp-col">
              <PolicyCards form={form} patch={patch} />
            </div>
            <div className="pp-col pp-sticky">
              <Strength form={form} />
              <Checker form={form} />
            </div>
          </div>
          <SaveBar busy={state === 'saving'} dirty={dirty} message={message?.text} onCancel={() => { setForm(loaded?.policy ?? form); setMessage(null); }} onSave={() => void save()} />
        </>
      ) : null}
      </div>
    </AdminPageLayout>
  );
}
