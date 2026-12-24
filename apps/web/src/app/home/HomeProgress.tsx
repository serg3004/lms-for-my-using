import { useTranslation } from 'react-i18next';

import type { AdminHome } from '../../shared/api/adminHome.js';
import type { ReportConfig } from '../../shared/api/reportLibrary.js';
import { Tabs } from '../../shared/ui.js';
import { PeriodSelect } from '../reports/PeriodSelect.js';
import type { ChartLine } from './homeGeometry.js';
import { ProgressChart } from './homeSvg.js';

export type ChartTab = 'all' | 'completions' | 'assignments';
const CHART_TABS: readonly ChartTab[] = ['all', 'completions', 'assignments'];
const CHART_PERIODS = ['7', '30', '90', 'custom'] as const;
const COLORS = { completions: '#4f46e5', assignments: '#06b6d4' } as const;

type Props = {
  series: AdminHome['series'];
  tab: ChartTab;
  onTab: (tab: ChartTab) => void;
  period: ReportConfig;
  onPeriod: (period: ReportConfig) => void;
  problem: string | null;
  lang: string;
};

/** «Прохождение обучения»: completions and new assignments over the chosen period (the numbers under the picture are the totals). */
export function HomeProgress({ series, tab, onTab, period, onPeriod, problem, lang }: Props) {
  const { t } = useTranslation();
  const keys = tab === 'all' ? (['completions', 'assignments'] as const) : ([tab] as const);
  const lines: ChartLine[] = keys.map((key) => ({ key, color: COLORS[key], name: t(`admin.home.chart.legend.${key}`), values: series[key].map((point) => point.value) }));
  const total = lines.reduce((sum, line) => sum + line.values.reduce((a, b) => a + b, 0), 0);
  const dates = series[keys[0]].map((point) => point.date);
  return (
    <section aria-labelledby="hm-chart" className="hd-card">
      <div className="hd-card__head hd-card__head--stack">
        <div>
          <h2 className="hd-card__title" id="hm-chart">{t('admin.home.chart.title', 'Learning progress')}</h2>
          <small>{t('admin.home.chart.total', { total })}</small>
        </div>
        <span className="hd-spacer" />
        <Tabs className="hd-seg" idPrefix="hm-chart" label={t('admin.home.chart.tabs', 'Chart data')} onChange={(key) => onTab(key as ChartTab)} tabs={CHART_TABS.map((key) => ({ key, label: t(`admin.home.chart.tab.${key}`, key) }))} value={tab} />
        <PeriodSelect chips config={period} label={t('admin.home.chart.period', 'Period')} onChange={onPeriod} periods={CHART_PERIODS} />
      </div>
      <div className="hd-card__body">
        {problem && <p className="rp-note rp-note--error" role="alert">{problem}</p>}
        <div aria-labelledby={`hm-chart-tab-${tab}`} id="hm-chart-panel" role="tabpanel">
          <ProgressChart dates={dates} label={t('admin.home.chart.title', 'Learning progress')} lang={lang} lines={lines} />
        </div>
        <div className="hd-legend">{lines.map((line) => <span key={line.key}><i style={{ background: line.color }} />{line.name}</span>)}</div>
      </div>
    </section>
  );
}
