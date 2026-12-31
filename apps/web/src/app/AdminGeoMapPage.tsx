import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CITIES, nearestCity } from '../features/workplaces/geoCities.js';
import { GeoMapSvg } from '../features/workplaces/GeoMapSvg.js';
import { GeoRulesDialog } from '../features/workplaces/GeoRulesDialog.js';
import { GeoSide, stateText } from '../features/workplaces/GeoSide.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { getGeoMap, type GeoPoint, type GeoState } from '../shared/api/workplaces.js';
import { CsvWindow } from '../shared/csvWindow.js';
import { Segmented } from '../shared/learning.js';
import { LineIcon, type LineIconName } from '../shared/lineIcons.js';
import { useOptionalSession } from '../shared/session.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useUrlFilters } from '../shared/urlState.js';
import { AfterConfirmation } from '../shared/AfterConfirmation.js';

type StateFilter = 'all' | GeoState;
type Filters = { state: StateFilter; checklist: string; city: string; days: number };
const PERIODS = [7, 30, 90] as const;
const START = { state: 'all', checklist: 'all', city: 'all', days: '30' };

type FilterProps = { value: Filters; points: GeoPoint[]; lang: string; onChange: (patch: Partial<Filters>) => void };

function FilterBar({ value, points, lang, onChange }: FilterProps) {
  const { t } = useTranslation();
  const checklists = [...new Map(points.map((item) => [item.checklistId, item.checklistTitle])).entries()].sort((a, b) => a[1].localeCompare(b[1], lang));
  const cities = CITIES.map(([id]) => id).filter((id) => points.some((item) => nearestCity(item.latitude, item.longitude) === id));
  const states: StateFilter[] = ['all', 'ok', 'warn', 'far', ...(points.some((item) => item.state === 'unknown') ? ['unknown' as const] : [])];
  return (
    <div className="gm-filters">
      <Segmented label={t('admin.geoMap.filterState')} onChange={(state: StateFilter) => onChange({ state })} options={states.map((item) => ({ value: item, label: t(`admin.geoMap.filter.${item}`) }))} value={value.state} />
      <label className="an-field">
        <span>{t('admin.geoMap.checklist')}</span>
        <select onChange={(event) => onChange({ checklist: event.target.value })} value={value.checklist}>
          <option value="all">{t('admin.geoMap.allChecklists')}</option>
          {checklists.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label className="an-field">
        <span>{t('admin.geoMap.cityLabel')}</span>
        <select onChange={(event) => onChange({ city: event.target.value })} value={value.city}>
          <option value="all">{t('admin.geoMap.allCities')}</option>
          {cities.map((id) => <option key={id} value={id}>{t(`admin.geoMap.city.${id}`)}</option>)}
        </select>
      </label>
      <label className="an-field">
        <span>{t('admin.geoMap.period')}</span>
        <select onChange={(event) => onChange({ days: Number(event.target.value) })} value={value.days}>
          {PERIODS.map((item) => <option key={item} value={item}>{t('admin.geoMap.days', { n: item })}</option>)}
        </select>
      </label>
    </div>
  );
}

function Numbers({ points }: { points: GeoPoint[] }) {
  const { t } = useTranslation();
  const far = points.filter((item) => item.state === 'far').length;
  // A place may have several QR codes (one per checklist): it is counted once.
  const places = new Set(points.flatMap((item) => (item.workplace ? [`${item.workplace.name}|${item.workplace.latitude}|${item.workplace.longitude}`] : []))).size;
  const average = points.length === 0 ? 0 : Math.round(points.reduce((sum, item) => sum + item.percentage, 0) / points.length);
  const tiles: Array<[LineIconName, string, string | number, boolean]> = [
    ['map', t('admin.geoMap.kpi.checks'), points.length, false],
    ['alert', t('admin.geoMap.kpi.far'), far, far > 0],
    ['building', t('admin.geoMap.kpi.places'), places, false],
    ['chart', t('admin.geoMap.kpi.average'), `${average}%`, false],
  ];
  return (
    <div className="an-tiles gm-kpi">
      {tiles.map(([icon, label, value, bad]) => (
        <div className={bad ? 'gm-kpi--bad' : undefined} key={label}><LineIcon name={icon} size={20} /><b>{value}</b><span>{label}</span></div>
      ))}
    </div>
  );
}

function CsvOfChecks({ points, onClose }: { points: GeoPoint[]; onClose: () => void }) {
  const { t } = useTranslation();
  const head = ['admin.geoMap.csv.workplace', 'admin.geoMap.checklist', 'admin.geoMap.subject', 'admin.geoMap.observer', 'admin.geoMap.when', 'admin.geoMap.result', 'admin.geoMap.csv.latitude', 'admin.geoMap.csv.longitude', 'admin.geoMap.csv.distance', 'admin.geoMap.csv.state'].map((key) => t(key));
  const rows = points.map((item) => [
    item.workplace?.name ?? '', item.checklistTitle, item.subjectName, item.observerName, item.at, `${item.percentage}%`,
    String(item.latitude), String(item.longitude), item.distanceMeters == null ? '' : String(item.distanceMeters), stateText(t, item.state),
  ]);
  return <AfterConfirmation onRefused={onClose}><CsvWindow fileName="check-map" onClose={onClose} rows={[head, ...rows]} title={t('admin.geoMap.csvTitle')} /></AfterConfirmation>;
}

export function GeoMapContent() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const roles = useOptionalSession()?.currentUser?.roles;
  const [kept, setKept] = useUrlFilters(START);
  const filters = useMemo<Filters>(() => ({ ...kept, state: kept.state as StateFilter, days: PERIODS.find((days) => String(days) === kept.days) ?? 30 }), [kept]);
  const [selected, setSelected] = useState('');
  const [dialog, setDialog] = useState<'rules' | 'csv' | null>(null);
  const map = useAsyncData((signal) => getGeoMap(filters.days, signal), [filters.days], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.geoMap.loadError'),
  });
  const loaded = map.state.status === 'loaded' ? map.state.data : null;
  const all = useMemo(() => loaded?.points ?? [], [loaded]);
  const shown = useMemo(() => all.filter((item) => (filters.state === 'all' || item.state === filters.state)
    && (filters.checklist === 'all' || item.checklistId === filters.checklist)
    && (filters.city === 'all' || nearestCity(item.latitude, item.longitude) === filters.city)), [all, filters]);
  const toggle = (id: string) => setSelected((previous) => (previous === id ? '' : id));

  if (map.state.status === 'loading') return <PageState message={t('admin.geoMap.loading')} variant="loading" />;
  if (map.state.status !== 'loaded') return <PageState message={map.state.status === 'notFound' ? '' : map.state.message} title={t('admin.geoMap.title')} variant="error" />;
  const { rules, truncated } = map.state.data;

  return (
    <div className="an-page gm-page">
      <div className="gm-bar">
        <FilterBar lang={lang} onChange={(patch) => { setKept((current) => ({ ...current, ...patch, days: String(patch.days ?? current.days) })); setSelected(''); }} points={all} value={filters} />
        <div className="an-actions">
          <Button className="lr-btn" disabled={shown.length === 0} onClick={() => setDialog('csv')} size="sm" type="button" variant="secondary"><LineIcon name="download" size={16} /> {t('admin.geoMap.csv.button')}</Button>
          <Button className="lr-btn" onClick={() => setDialog('rules')} size="sm" type="button" variant="secondary"><LineIcon name="gear" size={16} /> {t('admin.geoMap.rulesButton')}</Button>
        </div>
      </div>
      <Numbers points={shown} />
      {truncated ? <p className="an-note" role="status">{t('admin.geoMap.truncated')}</p> : null}
      <div className="gm-split">
        <section aria-labelledby="gm-map-title" className="an-card gm-mapcard">
          <header><h2 id="gm-map-title">{t('admin.geoMap.mapTitle')}</h2><small>{t('admin.geoMap.mapHint', { m: rules.radiusMeters })}</small></header>
          <div className="gm-map">
            <GeoMapSvg onSelect={toggle} points={shown} radiusMeters={rules.radiusMeters} selectedId={selected} />
            <ul aria-label={t('admin.geoMap.legend')} className="gm-legend">
              {(['ok', 'warn', 'far', 'unknown'] as const).filter((state) => state !== 'unknown' || shown.some((item) => item.state === state)).map((state) => <li className={`gm-${state}`} key={state}><i />{stateText(t, state)}</li>)}
            </ul>
          </div>
        </section>
        <GeoSide lang={lang} onSelect={toggle} points={shown} selected={shown.find((item) => item.id === selected)} />
      </div>
      {dialog === 'csv' && <CsvOfChecks onClose={() => setDialog(null)} points={shown} />}
      {dialog === 'rules' && <GeoRulesDialog onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void map.refresh(); }} readOnly={roles !== undefined && !roles.includes('admin')} rules={rules} />}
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
      <AdminPageHeader eyebrow={t('admin.geoMap.eyebrow')} subtitle={t('admin.geoMap.subtitle')} title={t('admin.geoMap.title')} />
      <GeoMapContent />
    </AdminPageLayout>
  );
}
