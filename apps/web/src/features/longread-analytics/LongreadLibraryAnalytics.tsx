import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
  CARD_IDS, createLongreadDashboard, deleteLongreadDashboard, getLongreadOverview, listLongreadDashboards, updateLongreadDashboard,
  type CardId, type CardSize, type Dashboard, type DashboardCard, type LongreadOverview, type OverviewPeriod, type OverviewQuery,
} from '../../shared/api/longreadOverview.js';
import { Button, Dialog } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';

const SIZES: CardSize[] = ['s', 'm', 'l'];
const defaultCards = (): DashboardCard[] => CARD_IDS.map((id) => ({ id, size: id === 'kpi' ? 'l' : 'm', hidden: false }));
const mainName = '';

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
function CardBody({ id, data }: { id: CardId; data: LongreadOverview }) {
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

const cardTitle = (t: (key: string, fallback: string) => string, id: CardId) => ({
  kpi: t('longreadLibraryAnalytics.card.kpi', 'Key numbers'), stops: t('longreadLibraryAnalytics.card.stops', 'Where readers stop'),
  perDay: t('longreadLibraryAnalytics.card.perDay', 'Views by day'), top: t('longreadLibraryAnalytics.card.top', 'Longreads'), departments: t('longreadLibraryAnalytics.card.departments', 'Finished by department'),
}[id]);

/**
 * The analytics tab of the longread library: filters (period, longread, employee), dashboards («Основной», your own) and the cards
 * of the current dashboard. «Настроить дашборд» turns on the layout mode: move a card (drag or the arrows), choose its size, hide it;
 * the changes are saved or cancelled together.
 */
export function LongreadLibraryAnalytics() {
  const { t } = useTranslation();
  const baseId = useId();
  const [filters, setFilters] = useState<OverviewQuery>({ period: 'month' });
  const [data, setData] = useState<LongreadOverview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dashboards, setDashboards] = useState<Dashboard[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DashboardCard[]>([]);
  const [draftName, setDraftName] = useState('');
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const dragFrom = useRef<number | null>(null);

  const mainLabel = t('longreadLibraryAnalytics.main', 'Main');
  const labelOf = useCallback((dashboard: Dashboard) => dashboard.name === mainName ? mainLabel : dashboard.name, [mainLabel]);

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    getLongreadOverview(filters, controller.signal).then(setData).catch((failure: unknown) => { if (!controller.signal.aborted) { void failure; setProblem(t('longreadLibraryAnalytics.loadError', 'Unable to load the analytics.')); } });
    return () => controller.abort();
  }, [filters, t]);

  const loadDashboards = useCallback(async (select?: string) => {
    try {
      const items = await listLongreadDashboards();
      setDashboards(items);
      setCurrentId((current) => select ?? (items.some((item) => item.id === current) ? current : items[0]?.id ?? null));
    } catch { setProblem(t('longreadLibraryAnalytics.dashboardError', 'Unable to load the dashboards.')); }
  }, [t]);
  useEffect(() => { void loadDashboards(); }, [loadDashboards]);

  const current = dashboards?.find((item) => item.id === currentId) ?? null;
  const shown = useMemo(() => (editing ? draft : current?.cards ?? defaultCards()), [editing, draft, current]);

  function startEditing() {
    if (!current) return;
    setDraft(current.cards.map((card) => ({ ...card })));
    setDraftName(labelOf(current));
    setEditing(true);
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= draft.length || from === to) return;
    setDraft((cards) => { const next = [...cards]; const [item] = next.splice(from, 1); next.splice(to, 0, item!); return next; });
  }
  const patch = (index: number, change: Partial<DashboardCard>) => setDraft((cards) => cards.map((card, at) => at === index ? { ...card, ...change } : card));

  async function save() {
    if (!current) return;
    setBusy(true); setProblem(null);
    try {
      const name = draftName.trim();
      await updateLongreadDashboard(current.id, { cards: draft, ...(name && name !== labelOf(current) ? { name } : {}) });
      await loadDashboards(current.id);
      setEditing(false);
    } catch { setProblem(t('longreadLibraryAnalytics.saveError', 'Unable to save the dashboard.')); }
    finally { setBusy(false); }
  }
  async function create() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true); setProblem(null);
    try { const created = await createLongreadDashboard(name); await loadDashboards(created.id); setNaming(false); setNewName(''); }
    catch { setProblem(t('longreadLibraryAnalytics.saveError', 'Unable to save the dashboard.')); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!current) return;
    setBusy(true);
    try { await deleteLongreadDashboard(current.id); setDeleting(false); setEditing(false); setCurrentId(null); await loadDashboards(); }
    catch { setProblem(t('longreadLibraryAnalytics.saveError', 'Unable to save the dashboard.')); setDeleting(false); }
    finally { setBusy(false); }
  }

  const set = (change: Partial<OverviewQuery>) => setFilters((value) => ({ ...value, ...change }));
  const periods: { key: OverviewPeriod; label: string }[] = [
    { key: 'week', label: t('longreadLibraryAnalytics.period.week', 'Week') }, { key: 'month', label: t('longreadLibraryAnalytics.period.month', 'Month') },
    { key: 'quarter', label: t('longreadLibraryAnalytics.period.quarter', 'Quarter') }, { key: 'custom', label: t('longreadLibraryAnalytics.period.custom', 'Custom period') },
  ];

  function onDrop(event: DragEvent<HTMLElement>, to: number) {
    event.preventDefault();
    if (dragFrom.current !== null) move(dragFrom.current, to);
    dragFrom.current = null;
  }

  const cards: ReactNode = data ? <div className="lra-grid">
    {shown.map((card, index) => card.hidden && !editing ? null : (
      <section aria-label={cardTitle(t, card.id)} className={`lra-card lra-card--${card.size}${card.hidden ? ' lra-card--hidden' : ''}${editing ? ' lra-card--editing' : ''}`} key={card.id}
        draggable={editing} onDragOver={editing ? (event) => event.preventDefault() : undefined} onDragStart={editing ? () => { dragFrom.current = index; } : undefined} onDrop={editing ? (event) => onDrop(event, index) : undefined}>
        <header className="lra-card__head">
          <h2>{cardTitle(t, card.id)}</h2>
          {editing && <div className="lra-card__tools">
            <button aria-label={t('longreadLibraryAnalytics.moveEarlier', 'Move earlier: {{title}}', { title: cardTitle(t, card.id) })} disabled={index === 0} onClick={() => move(index, index - 1)} type="button">↑</button>
            <button aria-label={t('longreadLibraryAnalytics.moveLater', 'Move later: {{title}}', { title: cardTitle(t, card.id) })} disabled={index === shown.length - 1} onClick={() => move(index, index + 1)} type="button">↓</button>
            <span aria-label={t('longreadLibraryAnalytics.size', 'Size: {{title}}', { title: cardTitle(t, card.id) })} className="lra-sizes" role="group">
              {SIZES.map((size) => <button aria-pressed={card.size === size} key={size} onClick={() => patch(index, { size })} type="button">{size.toUpperCase()}</button>)}
            </span>
            <label className="lra-hide"><input checked={card.hidden} onChange={(event) => patch(index, { hidden: event.target.checked })} type="checkbox" />{t('longreadLibraryAnalytics.hide', 'Hide')}</label>
          </div>}
        </header>
        <div className="lra-card__body"><CardBody data={data} id={card.id} /></div>
      </section>
    ))}
  </div> : <p role="status">{t('longreadLibraryAnalytics.loading', 'Loading…')}</p>;

  return <div className="lra">
    <div className="lra-top">
      <div className="lra-toolbar">
        {!editing ? <Button disabled={!current} onClick={startEditing} type="button" variant="secondary">{t('longreadLibraryAnalytics.customize', 'Customize dashboard')}</Button> : <>
          <Button disabled={busy} onClick={() => void save()} type="button" variant="primary">{t('common.save', 'Save')}</Button>
          <Button disabled={busy} onClick={() => setEditing(false)} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
          <Button disabled={busy} onClick={() => setDraft(defaultCards())} type="button" variant="ghost">{t('longreadLibraryAnalytics.reset', 'Reset layout')}</Button>
        </>}
      </div>
    </div>

    <section aria-label={t('longreadLibraryAnalytics.filters', 'Filters')} className="lra-filters">
      <label htmlFor={`${baseId}-period`}>{t('longreadLibraryAnalytics.filter.period', 'Period')}
        <select id={`${baseId}-period`} onChange={(event) => set({ period: event.target.value as OverviewPeriod })} value={filters.period}>
          {periods.map((period) => <option key={period.key} value={period.key}>{period.label}</option>)}
        </select>
      </label>
      {filters.period === 'custom' && <>
        <label htmlFor={`${baseId}-from`}>{t('longreadLibraryAnalytics.filter.from', 'From')}<input id={`${baseId}-from`} onChange={(event) => set({ from: event.target.value || undefined })} type="date" value={filters.from ?? ''} /></label>
        <label htmlFor={`${baseId}-to`}>{t('longreadLibraryAnalytics.filter.to', 'To')}<input id={`${baseId}-to`} onChange={(event) => set({ to: event.target.value || undefined })} type="date" value={filters.to ?? ''} /></label>
      </>}
      <label htmlFor={`${baseId}-longread`}>{t('longreadLibraryAnalytics.filter.longread', 'Longread')}
        <select id={`${baseId}-longread`} onChange={(event) => set({ longreadId: event.target.value || undefined })} value={filters.longreadId ?? ''}>
          <option value="">{t('longreadLibraryAnalytics.filter.allLongreads', 'All ({{count}})', { count: data?.longreads.length ?? 0 })}</option>
          {data?.longreads.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <label htmlFor={`${baseId}-employee`}>{t('longreadLibraryAnalytics.filter.employee', 'Employee')}
        <select id={`${baseId}-employee`} onChange={(event) => set({ userId: event.target.value || undefined })} value={filters.userId ?? ''}>
          <option value="">{t('longreadLibraryAnalytics.filter.allEmployees', 'All employees')}</option>
          {data?.employees.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </section>

    {problem && <p className="admin-form__error" role="alert">{problem}</p>}

    <div className="lra-boards">
      <div className="lra-tabbar">
        <div aria-label={t('longreadLibraryAnalytics.dashboards', 'Dashboards')} className="lib-tabs" role="tablist">
          {dashboards?.map((dashboard) => <button aria-selected={dashboard.id === currentId} className="lra-tab" disabled={editing && dashboard.id !== currentId} key={dashboard.id} onClick={() => setCurrentId(dashboard.id)} role="tab" type="button">{labelOf(dashboard)}</button>)}
        </div>
        {!editing && <button className="lra-add" onClick={() => setNaming(true)} type="button">+ {t('longreadLibraryAnalytics.newDashboard', 'New dashboard')}</button>}
      </div>
      {editing && <div className="lra-rename">
        <label htmlFor={`${baseId}-name`}>{t('longreadLibraryAnalytics.dashboardName', 'Dashboard name')}</label>
        <input id={`${baseId}-name`} maxLength={60} onChange={(event) => setDraftName(event.target.value)} value={draftName} />
        {current && dashboards && dashboards.length > 1 && <Button onClick={() => setDeleting(true)} type="button" variant="ghost">{t('longreadLibraryAnalytics.deleteDashboard', 'Delete dashboard')}</Button>}
      </div>}
    </div>

    {cards}

    <Dialog labelledBy={`${baseId}-new`} onClose={() => setNaming(false)} open={naming}>
      <h2 id={`${baseId}-new`}>{t('longreadLibraryAnalytics.newDashboard', 'New dashboard')}</h2>
      <form onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <label htmlFor={`${baseId}-newname`}>{t('longreadLibraryAnalytics.dashboardName', 'Dashboard name')}</label>
        <input autoFocus id={`${baseId}-newname`} maxLength={60} onChange={(event) => setNewName(event.target.value)} value={newName} />
        <div className="admin-table-actions" style={{ justifyContent: 'flex-end' }}>
          <Button disabled={busy} onClick={() => setNaming(false)} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
          <Button disabled={busy || !newName.trim()} type="submit" variant="primary">{t('longreadLibraryAnalytics.create', 'Create')}</Button>
        </div>
      </form>
    </Dialog>
    <ConfirmDialog busy={busy} cancelLabel={t('common.cancel', 'Cancel')} confirmLabel={t('longreadLibraryAnalytics.deleteDashboard', 'Delete dashboard')} danger
      message={t('longreadLibraryAnalytics.deleteMessage', 'The dashboard “{{name}}” will be deleted. The numbers stay as they are.', { name: current ? labelOf(current) : '' })}
      onCancel={() => setDeleting(false)} onConfirm={() => void remove()} open={deleting} title={t('longreadLibraryAnalytics.deleteDashboard', 'Delete dashboard')} />
  </div>;
}
