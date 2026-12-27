import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import type { GeoPoint, GeoState } from '../../shared/api/workplaces.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';

const STATE_FALLBACK: Record<GeoState, string> = { ok: 'In the zone, all good', warn: 'In the zone, with remarks', far: 'Out of the zone', unknown: 'No workplace to compare with' };
export const stateText = (t: TFunction, state: GeoState) => t(`admin.geoMap.state.${state}`, STATE_FALLBACK[state]);

/** «14.12.2026 08:00» in the language of the interface. */
const checkTime = (at: string, lang: string) => `${formatDate(at, lang, { day: '2-digit', month: '2-digit', year: 'numeric' })} ${formatDate(at, lang, { hour: '2-digit', minute: '2-digit' })}`;

function Details({ point, lang }: { point: GeoPoint; lang: string }) {
  const { t } = useTranslation();
  const [note, setNote] = useState<string | null>(null);
  const coordinates = `${point.latitude}, ${point.longitude}`;
  const metres = t('admin.geoMap.metres', 'm');
  const copy = () => {
    Promise.resolve(navigator.clipboard?.writeText(coordinates)).then(() => setNote(t('admin.geoMap.copied')), () => setNote(t('admin.geoMap.copyError')));
  };
  return (
    <div className="gm-detail">
      <div className="gm-detail__head"><b>{point.workplace?.name ?? t('admin.geoMap.noPlace', 'No workplace')}</b><span className={`gm-badge gm-${point.state}`}>{stateText(t, point.state)}</span></div>
      <dl className="gm-dl">
        <dt>{t('admin.geoMap.checklist', 'Checklist')}</dt><dd>{point.checklistTitle}</dd>
        <dt>{t('admin.geoMap.observer', 'Conducted by')}</dt><dd>{point.observerName}</dd>
        <dt>{t('admin.geoMap.subject', 'Employee')}</dt><dd>{point.subjectName}</dd>
        <dt>{t('admin.geoMap.when', 'When')}</dt><dd>{checkTime(point.at, lang)}</dd>
        <dt>{t('admin.geoMap.result', 'Result')}</dt><dd>{point.percentage}%</dd>
        <dt>{t('admin.geoMap.place', 'Place')}</dt>
        <dd>{coordinates}{point.accuracyMeters != null ? ` · ${t('admin.geoMap.accuracy', { m: Math.round(point.accuracyMeters) })}` : ''}</dd>
        <dt>{t('admin.geoMap.distance', 'From the workplace')}</dt>
        <dd>{point.distanceMeters == null ? '—' : `${point.distanceMeters} ${metres}`}</dd>
      </dl>
      <div className="an-actions">
        <a className="ds-button ds-button--secondary ds-button--sm" href={`https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=17/${point.latitude}/${point.longitude}`} rel="noopener noreferrer" target="_blank">{t('admin.geoMap.openBig', 'Open on a big map')}</a>
        <Button onClick={copy} size="sm" type="button" variant="secondary"><LineIcon name="copy" size={14} /> {t('admin.geoMap.copy')}</Button>
      </div>
      {note && <p className="an-hint" role="status">{note}</p>}
    </div>
  );
}

type Props = { points: GeoPoint[]; selected: GeoPoint | undefined; lang: string; onSelect: (id: string) => void };

/** The side of the map: the chosen check and the list of the latest ones. */
export function GeoSide({ points, selected, lang, onSelect }: Props) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('admin.geoMap.detailTitle', 'Check')} className="an-card gm-side">
      {selected ? <Details key={selected.id} lang={lang} point={selected} /> : <p className="gm-pick">{t('admin.geoMap.pick')}</p>}
      <ul className="gm-list">
        {points.slice(0, 40).map((item) => (
          <li key={item.id}>
            <button aria-pressed={item.id === selected?.id} className={item.id === selected?.id ? 'is-on' : ''} onClick={() => onSelect(item.id)} type="button">
              <i className={`gm-${item.state}`} />
              <span><b>{item.workplace?.name ?? item.checklistTitle}</b><small>{item.checklistTitle} · {checkTime(item.at, lang)}</small></span>
              <em>{item.percentage}%</em>
            </button>
          </li>
        ))}
        {points.length === 0 ? <li className="an-empty">{t('admin.geoMap.nothing', 'Nothing found.')}</li> : null}
      </ul>
    </section>
  );
}
