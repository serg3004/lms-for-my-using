import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { toCsv } from '../features/admin-users-import/importFile.js';
import { GeoMapSvg } from '../features/workplaces/GeoMapSvg.js';
import { GeoRulesDialog } from '../features/workplaces/GeoRulesDialog.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { getGeoMap, type GeoPoint, type GeoState } from '../shared/api/workplaces.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { formatDate } from '../shared/formatDate.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type StateFilter = 'all' | GeoState;
const FILTERS: StateFilter[] = ['all', 'ok', 'warn', 'far', 'unknown'];
const PERIODS = [7, 30, 90] as const;
const STATE_FALLBACK: Record<GeoState, string> = { ok: 'In the zone, all good', warn: 'In the zone, with remarks', far: 'Out of the zone', unknown: 'No workplace to compare with' };
const FILTER_FALLBACK: Record<StateFilter, string> = { all: 'All', ok: 'In the zone', warn: 'With remarks', far: 'Out of the zone', unknown: 'Not compared' };
const stateText = (t: TFunction, state: GeoState) => t(`admin.geoMap.state.${state}`, STATE_FALLBACK[state]);

function Details({ point, lang, onCopied }: { point: GeoPoint | undefined; lang: string; onCopied: (ok: boolean) => void }) {
  const { t } = useTranslation();
  if (!point) return <p className="hm-muted">{t('admin.geoMap.pick', 'Press a dot on the map or a row in the list to see where and when the check was made.')}</p>;
  const coordinates = `${point.latitude}, ${point.longitude}`;
  async function copy() {
    try { await navigator.clipboard.writeText(coordinates); onCopied(true); } catch { onCopied(false); }
  }
  return (
    <div className="gm-detail">
      <div className="gm-detail__head"><b>{point.workplace?.name ?? t('admin.geoMap.noPlace', 'No workplace')}</b><span className={`gm-badge gm-${point.state}`}>{stateText(t, point.state)}</span></div>
      <dl className="gm-dl">
        <dt>{t('admin.geoMap.checklist', 'Checklist')}</dt><dd>{point.checklistTitle}</dd>
        <dt>{t('admin.geoMap.observer', 'Conducted by')}</dt><dd>{point.observerName}</dd>
        <dt>{t('admin.geoMap.subject', 'Employee')}</dt><dd>{point.subjectName}</dd>
        <dt>{t('admin.geoMap.when', 'When')}</dt><dd>{formatDate(point.at, lang, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
        <dt>{t('admin.geoMap.result', 'Result')}</dt><dd>{point.percentage}%</dd>
        <dt>{t('admin.geoMap.place', 'Place')}</dt>
        <dd>{coordinates}{point.accuracyMeters != null ? ` · ±${Math.round(point.accuracyMeters)} ${t('admin.geoMap.metres', 'm')}` : ''}</dd>
        <dt>{t('admin.geoMap.distance', 'From the workplace')}</dt>
        <dd>{point.distanceMeters == null ? '—' : `${point.distanceMeters} ${t('admin.geoMap.metres', 'm')}`}</dd>
      </dl>
      <div className="hm-actions">
        <a className="ds-button ds-button--secondary ds-button--md" href={`https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=17/${point.latitude}/${point.longitude}`} rel="noopener noreferrer" target="_blank">{t('admin.geoMap.openBig', 'Open on a big map')}</a>
        <Button onClick={() => { void copy(); }} type="button" variant="secondary">{t('admin.geoMap.copy', 'Copy the place')}</Button>
      </div>
    </div>
  );
}

export function GeoMapContent() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [days, setDays] = useState<number>(30);
  const [filter, setFilter] = useState<StateFilter>('all');
  const [checklist, setChecklist] = useState('all');
  const [selected, setSelected] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const map = useAsyncData((signal) => getGeoMap(days, signal), [days], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.geoMap.loadError', 'Unable to load the map. Try again later.'),
  });

  const loaded = map.state.status === 'loaded' ? map.state.data : null;
  const all = useMemo(() => loaded?.points ?? [], [loaded]);
  const checklists = useMemo(() => [...new Map(all.map((item) => [item.checklistId, item.checklistTitle])).entries()].sort((a, b) => a[1].localeCompare(b[1], lang)), [all, lang]);
  const shown = useMemo(() => all.filter((item) => (filter === 'all' || item.state === filter) && (checklist === 'all' || item.checklistId === checklist)), [all, filter, checklist]);
  const current = shown.find((item) => item.id === selected);

  if (map.state.status === 'loading') return <PageState message={t('admin.geoMap.loading', 'Loading the map...')} variant="loading" />;
  if (map.state.status !== 'loaded') return <PageState message={map.state.status === 'notFound' ? '' : map.state.message} title={t('admin.geoMap.title', 'Check map')} variant="error" />;
  const { rules, truncated } = map.state.data;
  const far = shown.filter((item) => item.state === 'far').length;
  const places = new Set(shown.flatMap((item) => (item.workplace ? [item.workplace.id] : []))).size;
  const average = shown.length === 0 ? 0 : Math.round(shown.reduce((sum, item) => sum + item.percentage, 0) / shown.length);

  function exportCsv() {
    const rows = [[
      t('admin.geoMap.csv.workplace', 'Workplace'), t('admin.geoMap.checklist', 'Checklist'), t('admin.geoMap.subject', 'Employee'), t('admin.geoMap.observer', 'Conducted by'),
      t('admin.geoMap.when', 'When'), t('admin.geoMap.result', 'Result'), t('admin.geoMap.csv.latitude', 'Latitude'), t('admin.geoMap.csv.longitude', 'Longitude'),
      t('admin.geoMap.csv.distance', 'From the workplace, m'), t('admin.geoMap.csv.state', 'State'),
    ], ...shown.map((item) => [
      item.workplace?.name ?? '', item.checklistTitle, item.subjectName, item.observerName, item.at, `${item.percentage}%`,
      String(item.latitude), String(item.longitude), item.distanceMeters == null ? '' : String(item.distanceMeters), stateText(t, item.state),
    ])];
    downloadCsvFile('check-map.csv', toCsv(rows));
  }

  return (
    <div className="es-page">
      {notice ? <p className={`rp-note rp-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p> : null}
      <div className="es-card__head">
        <div className="gm-filters">
          <div aria-label={t('admin.geoMap.filterState', 'Show')} className="gm-seg" role="group">
            {FILTERS.map((item) => <button aria-pressed={filter === item} className={filter === item ? 'is-on' : ''} key={item} onClick={() => setFilter(item)} type="button">{t(`admin.geoMap.filter.${item}`, FILTER_FALLBACK[item])}</button>)}
          </div>
          <label className="rp-field">
            <span>{t('admin.geoMap.checklist', 'Checklist')}</span>
            <select onChange={(event) => { setChecklist(event.target.value); setSelected(''); }} value={checklist}>
              <option value="all">{t('admin.geoMap.allChecklists', 'All')}</option>
              {checklists.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
          <label className="rp-field">
            <span>{t('admin.geoMap.period', 'Period')}</span>
            <select onChange={(event) => { setDays(Number(event.target.value)); setSelected(''); }} value={days}>
              {PERIODS.map((item) => <option key={item} value={item}>{t('admin.geoMap.days', '{{n}} days', { n: item })}</option>)}
            </select>
          </label>
        </div>
        <div className="hm-actions">
          <Button disabled={shown.length === 0} onClick={exportCsv} type="button" variant="secondary">{t('admin.geoMap.csv.button', 'Table CSV')}</Button>
          <Button onClick={() => setRulesOpen(true)} type="button" variant="secondary">{t('admin.geoMap.rulesButton', 'Geolocation rules')}</Button>
        </div>
      </div>
      <div className="gm-kpi">
        <div className="es-card"><span className="hm-muted">{t('admin.geoMap.kpi.checks', 'Checks on the map')}</span><b>{shown.length}</b></div>
        <div className={`es-card${far > 0 ? ' gm-kpi--bad' : ''}`}><span className="hm-muted">{t('admin.geoMap.kpi.far', 'Out of the zone')}</span><b>{far}</b></div>
        <div className="es-card"><span className="hm-muted">{t('admin.geoMap.kpi.places', 'Workplaces')}</span><b>{places}</b></div>
        <div className="es-card"><span className="hm-muted">{t('admin.geoMap.kpi.average', 'Average result')}</span><b>{average}%</b></div>
      </div>
      {truncated ? <p className="rp-note" role="status">{t('admin.geoMap.truncated', 'Only the latest checks are shown. Narrow the period.')}</p> : null}
      <div className="gm-split">
        <section aria-labelledby="gm-map-title" className="es-card">
          <h2 id="gm-map-title">{t('admin.geoMap.mapTitle', 'Where the checks were made')}</h2>
          <p className="hm-muted">{t('admin.geoMap.mapHint', 'The ring around a workplace is the allowed distance ({{m}} m).', { m: rules.radiusMeters })}</p>
          <GeoMapSvg onSelect={(id) => setSelected((previous) => (previous === id ? '' : id))} points={shown} radiusMeters={rules.radiusMeters} selectedId={selected} />
          <ul aria-label={t('admin.geoMap.legend', 'Colours')} className="gm-legend">
            {(['ok', 'warn', 'far', 'unknown'] as const).map((state) => <li className={`gm-${state}`} key={state}><i />{stateText(t, state)}</li>)}
          </ul>
        </section>
        <section aria-labelledby="gm-side-title" className="es-card">
          <h2 id="gm-side-title">{t('admin.geoMap.detailTitle', 'Check')}</h2>
          <Details lang={lang} onCopied={(ok) => setNotice(ok ? { tone: 'ok', text: t('admin.geoMap.copied', 'The place is copied.') } : { tone: 'error', text: t('admin.geoMap.copyError', 'Unable to copy.') })} point={current} />
          <ul className="gm-list">
            {shown.slice(0, 40).map((item) => (
              <li key={item.id}>
                <button aria-pressed={item.id === selected} className={item.id === selected ? 'is-on' : ''} onClick={() => setSelected((previous) => (previous === item.id ? '' : item.id))} type="button">
                  <i className={`gm-${item.state}`} />
                  <span><b>{item.workplace?.name ?? item.checklistTitle}</b><small>{item.checklistTitle} · {formatDate(item.at, lang, { dateStyle: 'short', timeStyle: 'short' })}</small></span>
                  <em>{item.percentage}%</em>
                </button>
              </li>
            ))}
            {shown.length === 0 ? <li className="hm-muted">{t('admin.geoMap.nothing', 'Nothing found.')}</li> : null}
          </ul>
        </section>
      </div>
      {rulesOpen ? <GeoRulesDialog onClose={() => setRulesOpen(false)} onSaved={() => { setRulesOpen(false); void map.refresh(); }} rules={rules} /> : null}
    </div>
  );
}

export function AdminGeoMapPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.geoMap.title', 'Check map'), href: '/admin/geo-map', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader eyebrow={t('admin.geoMap.eyebrow', 'Analytics')} subtitle={t('admin.geoMap.subtitle', 'Where and when the checks were made: the place on the map, the distance from the workplace and the result.')} title={t('admin.geoMap.title', 'Check map')} />
      <GeoMapContent />
    </AdminPageLayout>
  );
}
