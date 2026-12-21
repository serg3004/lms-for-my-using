import { useCallback, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import type { ReportConfig, SavedReport } from '../shared/api/reportLibrary.js';
import { Tabs } from '../shared/ui.js';
import { GeoMapContent } from './AdminGeoMapPage.js';
import { HistoryTab, SavedTab, SchedulesTab } from './reports/LibraryTabs.js';
import { DEFAULT_PROGRESS_CONFIG } from './reports/model.js';
import { ProgressTab } from './reports/ProgressTab.js';
import { TemplatesTab } from './reports/TemplatesTab.js';

const TABS = ['progress', 'templates', 'saved', 'schedules', 'history', 'map'] as const;
type TabKey = (typeof TABS)[number];
const FALLBACK: Record<TabKey, string> = { progress: 'Progress', templates: 'Ready reports', saved: 'Saved', schedules: 'Schedule', history: 'History', map: 'On the map' };

export function ReportsContent() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: TabKey = (TABS as readonly string[]).includes(raw ?? '') ? (raw as TabKey) : 'progress';
  const [progress, setProgress] = useState<ReportConfig>(DEFAULT_PROGRESS_CONFIG);
  const [request, setRequest] = useState<{ kind: string; config: ReportConfig } | null>(null);
  const go = (next: TabKey) => setParams(next === 'progress' ? {} : { tab: next }, { replace: true });
  const handled = useCallback(() => setRequest(null), []);

  function openSaved(item: SavedReport) {
    if (item.kind === 'progress') {
      setProgress({ ...DEFAULT_PROGRESS_CONFIG, ...item.config });
      go('progress');
    } else {
      setRequest({ kind: item.kind, config: item.config });
      go('templates');
    }
  }

  return (
    <div className="rp-page">
      <Tabs
        idPrefix="rp"
        label={t('admin.reportsPage.tabsLabel', 'Report sections')}
        onChange={(key) => go(key as TabKey)}
        tabs={TABS.map((key) => ({ key, label: t(`admin.reportsPage.tab.${key}`, FALLBACK[key]) }))}
        value={tab}
      />
      <div aria-labelledby={`rp-tab-${tab}`} id="rp-panel" role="tabpanel">
        {tab === 'progress' && <ProgressTab config={progress} onConfig={setProgress} />}
        {tab === 'templates' && <TemplatesTab onRequestHandled={handled} request={request} />}
        {tab === 'saved' && <SavedTab onOpen={openSaved} />}
        {tab === 'schedules' && <SchedulesTab />}
        {tab === 'history' && <HistoryTab />}
        {tab === 'map' && <GeoMapContent />}
      </div>
    </div>
  );
}

export function AdminReportsPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.reportsPage.title', 'Reports'), href: '/admin/reports', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        eyebrow={t('admin.reportsPage.eyebrow', 'Analytics')}
        subtitle={t('admin.reportsPage.subtitle', 'Progress by slices, ready reports, saved views, schedule and history of files.')}
        title={t('admin.reportsPage.title', 'Reports')}
      />
      <ReportsContent />
    </AdminPageLayout>
  );
}
