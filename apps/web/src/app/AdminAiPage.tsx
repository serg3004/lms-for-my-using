import { useTranslation } from 'react-i18next';

import { AiSettingsPanel } from '../features/ai-assist/AiSettingsPanel.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';

/** PR 560: administrator screen of the AI layer (the settings and usage live in `AiSettingsPanel`). */
export function AdminAiPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('ai.navTitle'), href: '/admin/ai', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <AdminPageHeader eyebrow={t('ai.eyebrow')} title={t('ai.title')} subtitle={t('ai.subtitle')} />
      <AiSettingsPanel />
    </AdminPageLayout>
  );
}
