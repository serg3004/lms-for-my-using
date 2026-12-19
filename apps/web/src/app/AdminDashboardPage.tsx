import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { useSession } from '../shared/session.js';
import { AdminHomeContent } from './home/AdminHomeContent.js';
import { greetingFor } from './home/model.js';

/** Stage 27.13: the home page of an administrator (the data and the pieces are in `./home`). */
export function AdminDashboardPage() {
  const { t, i18n } = useTranslation();
  const { currentUser } = useSession();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  const name = currentUser?.firstName || currentUser?.email || '';
  const today = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const navItems: AdminNavItem[] = [{ label: t('admin.title', 'Admin dashboard'), href: '/admin', isCurrent: true }];

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      navItems={navItems}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
    >
      <AdminPageHeader
        eyebrow={t('admin.eyebrow', 'Administrator')}
        primary={
          <span className="hm-actions">
            <Link className="ds-button ds-button--secondary ds-button--md" to="/admin/reports">{t('admin.home.actions.report', 'Report')}</Link>
            <Link className="ds-button ds-button--secondary ds-button--md" to="/admin/assignments">{t('admin.home.actions.assign', 'Assign a course')}</Link>
            <Link className="ds-button ds-button--primary ds-button--md" to="/admin/users">{t('admin.home.actions.createUser', 'Create a user')}</Link>
          </span>
        }
        subtitle={today}
        title={t(`admin.home.greeting.${greetingFor(new Date().getHours())}`, 'Hello, {{name}}', { name })}
      />
      <AdminHomeContent />
    </AdminPageLayout>
  );
}
