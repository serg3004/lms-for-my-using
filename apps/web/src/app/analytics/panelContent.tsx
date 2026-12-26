import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';

import type { OverviewResponse } from '../../shared/api/analytics.js';
import { formatDate } from '../../shared/formatDate.js';
import type { PanelId } from './boards.js';
import { Donut, HBars, HeatTable, LineChart } from './charts.js';

const STATUS_COLORS = { passed: '#067647', inProgress: '#4f46e5', overdue: '#b91c1c', notStarted: '#64748b' };
const BAND_COLORS = ['#b91c1c', '#d97706', '#06b6d4', '#067647'];
const BANDS = ['0–49%', '50–69%', '70–84%', '85–100%'];
const HOURS = ['8', '10', '12', '14', '16', '18'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

type Context = { data: OverviewResponse; t: TFunction; language: string };

function kpis({ data, t }: Context) {
  const tiles = [
    ['done', `${data.kpi.percent}%`], ['score', data.kpi.avgScore === null ? '—' : `${data.kpi.avgScore}%`], ['overdue', data.kpi.overdue],
    ['active', data.kpi.activeUsers], ['courses', data.kpi.courses], ['certificates', data.kpi.certificates],
  ] as const;
  return (
    <div className="an-kpis">
      {tiles.map(([key, value]) => <div key={key}><b>{value}</b><span>{t(`analytics.kpi.${key}`)}</span><small>{['done', 'overdue', 'active', 'courses'].includes(key) ? t(`analytics.kpi.${key}Note`) : ''}</small></div>)}
    </div>
  );
}

function rank({ data, t }: Context) {
  if (data.ranking.length === 0) return <p className="an-empty">{t('analytics.noData')}</p>;
  return (
    <ol className="an-rank">
      {data.ranking.slice(0, 5).map((person, index) => <li key={person.id}><b>{index + 1}</b><span>{person.name}</span><em>{person.percent}%</em></li>)}
    </ol>
  );
}

function statuses({ data, t }: Context) {
  const items = (['passed', 'inProgress', 'overdue', 'notStarted'] as const).map((key) => ({ key, label: t(`analytics.status.${key}`), value: data.kpi[key], color: STATUS_COLORS[key] }));
  return <Donut items={items} label={t('analytics.panel.status')} />;
}

function heat({ data, t }: Context) {
  const rows = data.heatmap.map((cells, index) => ({ key: t(`analytics.day.${DAYS[index]!}`), cells: cells.map((count) => (count === 0 ? null : count)) }));
  return <HeatTable cols={HOURS} label={t('analytics.panel.heat')} rows={rows} />;
}

const CONTENT: Record<PanelId, (context: Context) => ReactNode> = {
  kpi: kpis,
  dyn: ({ data, t, language }) => <LineChart label={t('analytics.completions')} points={data.series.map((point) => ({ key: point.date, label: formatDate(point.date, language, { day: '2-digit', month: '2-digit' }), value: point.value }))} />,
  status: statuses,
  dep: ({ data }) => <HBars items={data.byDepartment.map((item) => ({ key: item.id, label: item.name, value: item.percent }))} unit="%" />,
  over: ({ data }) => <HBars items={data.overdueByCourse.slice(0, 6).map((item) => ({ key: item.id, label: item.name, value: item.overdue, color: BAND_COLORS[0] }))} />,
  score: ({ data }) => <HBars items={data.scoreBands.map((value, index) => ({ key: BANDS[index]!, label: BANDS[index]!, value, color: BAND_COLORS[index] }))} unit="%" />,
  heat,
  rank,
  types: ({ data, t }) => <HBars items={data.materialTypes.map((item) => ({ key: item.type, label: t(`analytics.material.${item.type}`), value: item.count }))} />,
};

export function panelContent(id: PanelId, context: Context): ReactNode {
  return CONTENT[id](context);
}
