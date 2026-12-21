import { useTranslation } from 'react-i18next';

import { LongreadLibraryAnalytics } from '../features/longread-analytics/LongreadLibraryAnalytics.js';
import { AdminPageHeader, AdminPageLayout } from '../shared/adminPage.js';
import { PageTabs } from '../shared/libraryChrome.js';

/** Stage 27.16: the tab «Аналитика» of the longread library. */
export function AdminLongreadsAnalyticsPage() {
  const { t } = useTranslation();
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={[{ label: t('admin.longreadList.title', 'Longreads'), href: '/admin/longreads', isCurrent: true }]}>
      <PageTabs items={[{ href: '/admin/longreads', label: t('admin.longreadList.tabs.library', 'Longreads') }, { href: '/admin/longreads/analytics', label: t('admin.longreadList.tabs.analytics', 'Analytics'), current: true }]} />
      <AdminPageHeader
        eyebrow={t('admin.longreadList.eyebrow', 'Materials')}
        title={t('longreadLibraryAnalytics.title', 'Longread analytics')}
        subtitle={t('longreadLibraryAnalytics.subtitle', 'Views, finished reading and engagement for the chosen longreads or for all at once.')}
      />
      <LongreadLibraryAnalytics />
    </AdminPageLayout>
  );
}
