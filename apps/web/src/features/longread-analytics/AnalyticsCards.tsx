import { useTranslation } from 'react-i18next';

import type { CardId, LongreadOverview } from '../../shared/api/longreadOverview.js';

function Bars({ rows }: { rows: { label: string; value: number; hint?: string }[] }) {
  return <ul className="lra-bars">
    {rows.map((row) => <li key={row.label}>
      <span className="lra-bars__label" title={row.label}>{row.label}</span>
      <span aria-hidden="true" className="lra-bars__track"><span className="lra-bars__fill" style={{ inlineSize: `${Math.max(2, Math.min(100, row.value))}%` }} /></span>
      <span className="lra-bars__value">{row.value}%{row.hint ? <small> · {row.hint}</small> : null}</span>
    </li>)}
  </ul>;
}

function PerDayChart({ rows, label }: { rows: LongreadOverview['perDay']; label: string }) {
  const max = Math.max(1, ...rows.map((row) => row.views));
  const width = 480, height = 160, pad = 24;
  const x = (index: number) => pad + (rows.length <= 1 ? 0 : (index / (rows.length - 1)) * (width - pad * 2));
  const y = (value: number) => height - pad - (value / max) * (height - pad * 2);
  const line = rows.map((row, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(row.views).toFixed(1)}`).join(' ');
  const area = rows.length ? `${line} L${x(rows.length - 1).toFixed(1)},${height - pad} L${x(0).toFixed(1)},${height - pad} Z` : '';
  return <svg aria-label={label} className="lra-chart" role="img" viewBox={`0 0 ${width} ${height}`}>
    {[0, 0.5, 1].map((part) => <g key={part}>
      <line className="lra-chart__grid" x1={pad} x2={width - pad} y1={y(max * part)} y2={y(max * part)} />
      <text className="lra-chart__axis" x={pad - 6} y={y(max * part) + 4} textAnchor="end">{Math.round(max * part)}</text>
    </g>)}
    {area && <path className="lra-chart__area" d={area} />}
    {line && <path className="lra-chart__line" d={line} fill="none" />}
    {rows.length > 0 && <>
      <text className="lra-chart__axis" x={pad} y={height - 6}>{rows[0]!.day.slice(5)}</text>
      <text className="lra-chart__axis" x={width - pad} y={height - 6} textAnchor="end">{rows[rows.length - 1]!.day.slice(5)}</text>
    </>}
  </svg>;
}

/** Stage 27.16: the cards of the analytics page; the numbers come from one answer of the server. */
export function CardBody({ id, data }: { id: CardId; data: LongreadOverview }) {
  const { t } = useTranslation();
  const none = <p className="lra-empty">{t('longreadLibraryAnalytics.empty', 'No data for this period.')}</p>;
  if (id === 'kpi') {
    const k = data.kpi;
    const tiles: { value: string; label: string; hint?: string }[] = [
      { value: String(k.views), label: t('longreadLibraryAnalytics.kpi.views', 'Views'), hint: t('longreadLibraryAnalytics.kpi.perPeriod', 'for the period') },
      { value: `${k.finishedPercent}%`, label: t('longreadLibraryAnalytics.kpi.finished', 'Finished reading') },
      { value: k.medianMinutes === null ? '—' : t('longreadLibraryAnalytics.kpi.minutes', '{{minutes}} min', { minutes: k.medianMinutes }), label: t('longreadLibraryAnalytics.kpi.time', 'Median time') },
      { value: `${k.answeredPercent}%`, label: t('longreadLibraryAnalytics.kpi.answered', 'Answered the questions') },
      { value: String(k.notes), label: t('longreadLibraryAnalytics.kpi.notes', 'Notes') },
    ];
    return <div className="lra-kpis">{tiles.map((tile) => <div className="lra-kpi" key={tile.label}><strong>{tile.value}</strong><span>{tile.label}</span>{tile.hint ? <small>{tile.hint}</small> : null}</div>)}</div>;
  }
  if (id === 'stops') return data.stops.length ? <Bars rows={data.stops.map((row) => ({ label: row.title, value: row.percent }))} /> : none;
  if (id === 'perDay') return data.kpi.views ? <PerDayChart label={t('longreadLibraryAnalytics.card.perDay', 'Views by day')} rows={data.perDay} /> : none;
  if (id === 'top') return data.top.length ? <table className="lra-table"><thead><tr>
    <th>{t('longreadLibraryAnalytics.top.title', 'Longread')}</th><th>{t('longreadLibraryAnalytics.top.views', 'Views')}</th><th>{t('longreadLibraryAnalytics.top.readers', 'Readers')}</th><th>{t('longreadLibraryAnalytics.top.finished', 'Finished')}</th>
  </tr></thead><tbody>{data.top.map((row) => <tr key={row.id}>
    <td><a href={`/admin/longreads/${encodeURIComponent(row.id)}/analytics`}>{row.title}</a></td><td>{row.views}</td><td>{row.readers}</td><td>{row.finishedPercent}%</td>
  </tr>)}</tbody></table> : none;
  return data.departments.length ? <Bars rows={data.departments.map((row) => ({ label: row.name ?? t('longreadLibraryAnalytics.noDepartment', 'No department'), value: row.finishedPercent, hint: t('longreadLibraryAnalytics.departmentReaders', '{{count}} readers', { count: row.readers }) }))} /> : none;
}

export const cardTitle = (t: (key: string, fallback: string) => string, id: CardId) => ({
  kpi: t('longreadLibraryAnalytics.card.kpi', 'Key numbers'), stops: t('longreadLibraryAnalytics.card.stops', 'Where readers stop'),
  perDay: t('longreadLibraryAnalytics.card.perDay', 'Views by day'), top: t('longreadLibraryAnalytics.card.top', 'Longreads'), departments: t('longreadLibraryAnalytics.card.departments', 'Finished by department'),
}[id]);
