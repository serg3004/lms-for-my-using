import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { Segmented } from '../shared/learning.js';
import { useOptionalSession } from '../shared/session.js';
import { BuilderView } from './analytics/BuilderView.js';
import { DashboardView } from './analytics/DashboardView.js';

/** The report builder is for those who may read the analytics of courses («an.build»): not the mentor. */
const BUILDER_ROLES = ['admin', 'manager', 'instructor'];

export function AnalyticsContent() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const roles = useOptionalSession()?.currentUser?.roles;
  const canBuild = roles === undefined || roles.some((role) => BUILDER_ROLES.includes(role));
  const view = canBuild && params.get('tab') === 'builder' ? 'builder' : 'dashboard';
  return (
    <div className="an-page">
      {canBuild && (
        <Segmented
          label={t('analytics.viewsLabel')}
          onChange={(next) => setParams(next === 'builder' ? { tab: 'builder' } : {}, { replace: true })}
          options={[{ value: 'dashboard', label: t('analytics.views.dashboard') }, { value: 'builder', label: t('analytics.views.builder') }]}
          value={view}
        />
      )}
      {view === 'builder' ? <BuilderView /> : <DashboardView />}
    </div>
  );
}

export function AdminAnalyticsPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('analytics.builder.title'), href: '/admin/analytics', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AnalyticsContent />
    </AdminPageLayout>
  );
}
