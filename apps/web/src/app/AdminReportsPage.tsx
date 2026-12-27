import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import type { ReportConfig } from '../shared/api/reportLibrary.js';
import { Segmented, useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useOptionalSession } from '../shared/session.js';
import { Button, PageState } from '../shared/ui.js';
import { GeoMapContent } from './AdminGeoMapPage.js';
import { CatalogTab } from './reports/CatalogTab.js';
import { HistoryTab, SavedTab, SchedulesTab, useKindTitle } from './reports/LibraryTabs.js';
import { DEFAULT_PROGRESS_CONFIG } from './reports/model.js';
import { ProgressTab } from './reports/ProgressTab.js';
import { ReportWindows } from './reports/ReportWindows.js';
import { useLibrary, type Library } from './reports/useLibrary.js';
import { useReportActions } from './reports/useReportActions.js';
import { useKept } from '../shared/urlState.js';

const TABS = ['map', 'progress', 'templates', 'saved', 'schedules', 'history'] as const;
type TabKey = (typeof TABS)[number];

/** Who sees what: the library of reports is the administrator's; the map and the analysis are also for managers, instructors and mentors. */
function useAccess() {
  const roles = useOptionalSession()?.currentUser?.roles;
  const admin = roles === undefined || roles.includes('admin');
  const manager = Boolean(roles?.includes('manager'));
  return { admin, export: admin || manager, team: manager && !admin };
}

type Actions = ReturnType<typeof useReportActions>;

function LibraryPanel({ tab, library, actions, kindTitle }: { tab: TabKey; library: Library; actions: Actions; kindTitle: (kind: string) => string }) {
  const { t } = useTranslation();
  const { templates, saved, schedules, history } = library;
  const list = tab === 'templates' ? templates : tab === 'saved' ? saved : tab === 'schedules' ? schedules : history;
  if (list.failed) return <PageState message={t('admin.reportsPage.listError')} title={t('admin.reportsPage.title')} variant="error" />;
  if (!list.items || !templates.items) return <PageState message={t('admin.reportsPage.loading')} variant="loading" />;
  if (tab === 'templates') return <CatalogTab onMake={(template) => actions.open({ type: 'build', template })} templates={templates.items} />;
  if (tab === 'saved') {
    return (
      <SavedTab
        items={(saved.items ?? []).filter((item) => item.kind !== 'progress')}
        onDelete={(item) => void actions.removeSaved(item)}
        onMake={(item) => void actions.make(item.kind, item.config, item.config.format ?? 'csv')}
        onRename={(item) => actions.open({ type: 'rename', item })}
        onSchedule={(item) => actions.open({ type: 'schedule', start: { kind: item.kind, config: item.config, name: kindTitle(item.kind) === item.name ? undefined : item.name } })}
        templates={templates.items}
      />
    );
  }
  if (tab === 'schedules') {
    return <SchedulesTab items={schedules.items ?? []} onDelete={(item) => void actions.removeSchedule(item)} onEdit={(item) => actions.open({ type: 'schedule', start: { item } })} onSend={(item) => void actions.send(item)} onToggle={(item) => void actions.toggle(item)} templates={templates.items} />;
  }
  return <HistoryTab items={history.items ?? []} onRepeat={(item) => void actions.repeat(item)} />;
}

function counts(library: Library): Partial<Record<TabKey, number>> {
  return {
    templates: library.templates.items?.length,
    saved: library.saved.items?.filter((item) => item.kind !== 'progress').length,
    schedules: library.schedules.items?.length,
    history: library.history.items?.length,
  };
}

/** The buttons beside the title: the manager's team report and, for administrators, a new timetable. */
function HeaderActions({ access, onSchedule }: { access: ReturnType<typeof useAccess>; onSchedule: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      {access.team && <Link className="ds-button ds-button--secondary ds-button--md" to="/manager/reports">{t('manager.navReports')}</Link>}
      {access.admin && <Button className="lr-btn" onClick={onSchedule} type="button" variant="secondary"><LineIcon name="clock" size={16} /> {t('admin.reportsPage.scheduleNew')}</Button>}
    </>
  );
}

export function ReportsContent() {
  const { t, i18n } = useTranslation();
  const access = useAccess();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const library = useLibrary((i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2), access.admin);
  const actions = useReportActions(library, toast.show);
  const kindTitle = useKindTitle(library.templates.items ?? []);
  const [progress, setProgress] = useKept<ReportConfig>('progress', DEFAULT_PROGRESS_CONFIG);
  const tabs = access.admin ? TABS : (['map', 'progress'] as const);
  const raw = params.get('tab');
  const tab: TabKey = (tabs as readonly string[]).includes(raw ?? '') ? (raw as TabKey) : 'progress';
  const go = (next: TabKey) => setParams(next === 'progress' ? {} : { tab: next }, { replace: true });
  const total = counts(library);
  const views = {
    items: library.saved.items?.filter((item) => item.kind === 'progress') ?? [],
    save: (name: string, config: ReportConfig) => void actions.saveReport(name, 'progress', config),
    remove: (item: Parameters<Actions['removeSaved']>[0]) => void actions.removeSaved(item),
  };

  return (
    <div className="an-page">
      <AdminPageHeader
        eyebrow={t('admin.reportsPage.eyebrow')}
        primary={<HeaderActions access={access} onSchedule={() => actions.open({ type: 'schedule', start: {} })} />}
        subtitle={t('admin.reportsPage.subtitle')}
        title={t('admin.reportsPage.title')}
      />
      <Segmented
        label={t('admin.reportsPage.tabsLabel')}
        onChange={go}
        options={tabs.map((key) => ({ value: key, label: <>{t(`admin.reportsPage.tab.${key}`)}{total[key] === undefined ? null : <em>{total[key]}</em>}</> }))}
        value={tab}
      />
      {tab === 'progress' && <ProgressTab config={progress} onConfig={setProgress} onExport={access.export ? (config, format) => void actions.download('progress', config, format) : undefined} onReset={() => toast.show(t('admin.reportsPage.filtersReset'))} views={access.admin ? views : undefined} />}
      {tab === 'map' && <GeoMapContent />}
      {tab !== 'progress' && tab !== 'map' && <LibraryPanel actions={actions} kindTitle={kindTitle} library={library} tab={tab} />}
      <ReportWindows
        current={actions.current}
        kindTitle={kindTitle}
        onMake={(kind, config, format) => void actions.make(kind, config, format)}
        onRename={(item, name) => void actions.rename(item, name)}
        onSaveReport={(name, kind, config) => void actions.saveReport(name, kind, config)}
        onScheduled={() => { actions.open(null); toast.show(t('admin.reportsPage.scheduled')); void library.schedules.reload(); go('schedules'); }}
        open={actions.open}
        templates={library.templates.items ?? []}
      />
      {toast.node}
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
      <ReportsContent />
    </AdminPageLayout>
  );
}
