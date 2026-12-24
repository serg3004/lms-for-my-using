import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { getAdminHome, type AdminHome } from '../../shared/api/adminHome.js';
import { periodBounds, type ReportConfig } from '../../shared/api/reportLibrary.js';
import { PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { OPEN_TOUR_EVENT } from '../../shared/shell/AdminShell.js';
import { periodProblem } from '../reports/model.js';
import { HomeActivity, HomeDeadlines } from './HomeActivity.js';
import { HomeAttention } from './HomeAttention.js';
import { HomeDepartments, HomeFunnel } from './HomeFunnel.js';
import { HomeHeat } from './HomeHeat.js';
import { HomeKpis } from './HomeKpis.js';
import { HomeProgress, type ChartTab } from './HomeProgress.js';
import { HomeWizard } from './HomeWizard.js';
import type { ActivityTab } from './model.js';
import { SystemCard } from './SystemCard.js';

/** The data of the home page; while a new period loads (or a custom one is not finished) the previous numbers stay on the screen. */
function useHomeData(period: ReportConfig) {
  const { t } = useTranslation();
  const problem = periodProblem(period);
  const bounds = periodBounds(period);
  const { state, reload } = useAsyncData<AdminHome | null>(
    (signal) => (problem ? Promise.resolve(null) : getAdminHome(bounds, signal)),
    [JSON.stringify(period)],
    {
      unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.home.loadError', 'Unable to load the home page. Try again later.'),
    },
  );
  const last = useRef<AdminHome | null>(null);
  if (state.status === 'loaded' && state.data) last.current = state.data;
  return { state, reload, data: (state.status === 'loaded' ? state.data : null) ?? last.current, problem };
}

/** The home page of an administrator: «Начало работы» first, then the greeting (`header`), the four numbers and the blocks below. */
export function AdminHomeContent({ header }: { header: ReactNode }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [period, setPeriod] = useState<ReportConfig>({ period: '30' });
  const [chartTab, setChartTab] = useState<ChartTab>('all');
  const [activityTab, setActivityTab] = useState<ActivityTab>('all');
  const { state, reload, data, problem } = useHomeData(period);

  if (state.status === 'loading' && !data) return <PageState message={t('admin.loading', 'Loading admin dashboard...')} variant="loading" />;
  if ((state.status === 'error' || state.status === 'unauthenticated') && !data) return <PageState message={state.message} title={t('admin.title', 'Admin dashboard')} variant="error" />;
  const problemText = problem === 'order' ? t('admin.reportsPage.periodOrder', 'The start day is after the end day.') : problem ? t('admin.reportsPage.periodIncomplete', 'Choose both days.') : null;

  return (
    <div className="hd-page">
      {data && <HomeWizard onboarding={data.onboarding} onTour={() => window.dispatchEvent(new Event(OPEN_TOUR_EVENT))} />}
      {header}
      {data?.truncated && <p className="rp-note" role="status">{t('admin.reportsPage.truncated', 'There is too much data: only the first 5000 records are counted. Narrow the period or add a filter.')}</p>}
      {data && (
        <>
          <HomeKpis kpi={data.kpi} />
          <div className="hd-grid hd-grid--wide">
            <HomeProgress lang={lang} onPeriod={setPeriod} onTab={setChartTab} period={period} problem={problemText} series={data.series} tab={chartTab} />
            <HomeAttention data={data.attention} onReload={() => { void reload(); }} />
          </div>
          <div className="hd-grid hd-grid--three">
            <HomeFunnel funnel={data.funnel} />
            <HomeDepartments departments={data.departments} />
            <SystemCard lang={lang} />
          </div>
          <div className="hd-grid hd-grid--two">
            <HomeDeadlines items={data.deadlines} lang={lang} now={Date.now()} />
            <HomeActivity items={data.activity} now={Date.now()} onTab={setActivityTab} tab={activityTab} />
          </div>
          <HomeHeat heat={data.heatmap} />
        </>
      )}
    </div>
  );
}
