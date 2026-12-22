import { useTranslation } from 'react-i18next';

import { AiSettingsPanel } from '../features/ai-assist/AiSettingsPanel.js';
import { AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';

/** Stage 27.20: administrator screen of the AI layer: the helper, what it can do, who may use it, the trial chat and the usage. */
export function AdminAiPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('aiPage.navTitle'), href: '/admin/ai', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <AiSettingsPanel />
    </AdminPageLayout>
  );
}
