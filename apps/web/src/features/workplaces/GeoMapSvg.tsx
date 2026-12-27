import { useMemo, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { GeoPoint } from '../../shared/api/workplaces.js';
import { CITIES } from './geoCities.js';
import { MAP_HEIGHT, MAP_WIDTH, project } from './geoProject.js';

const GRID = 6;

/** The schematic map: workplaces as rings of the allowed distance, checks as coloured dots; a dot is a button. */
export function GeoMapSvg({ points, radiusMeters, selectedId, onSelect }: { points: GeoPoint[]; radiusMeters: number; selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const map = useMemo(() => (points.length > 0 ? project(points) : null), [points]);
  const zones = useMemo(() => [...new Map(points.flatMap((item) => (item.workplace ? [[item.workplace.id, item.workplace] as const] : []))).values()], [points]);
  if (!map) return <p className="hm-muted gm-empty">{t('admin.geoMap.empty', 'No checks with a place for the chosen period and filters.')}</p>;

  const press = (event: KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(id); }
  };
  return (
    <svg aria-label={t('admin.geoMap.mapLabel', 'Map of the checks')} className="gm-svg" role="group" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}>
      <g aria-hidden="true" className="gm-grid">
        {Array.from({ length: GRID + 1 }, (_, index) => (
          <g key={index}>
            <line x1={(MAP_WIDTH * index) / GRID} x2={(MAP_WIDTH * index) / GRID} y1={0} y2={MAP_HEIGHT} />
            <line x1={0} x2={MAP_WIDTH} y1={(MAP_HEIGHT * index) / GRID} y2={(MAP_HEIGHT * index) / GRID} />
          </g>
        ))}
      </g>
      <g aria-hidden="true" className="gm-cities">
        {CITIES.filter(([, lat, lng]) => map.x(lng) > 0 && map.x(lng) < MAP_WIDTH && map.y(lat) > 0 && map.y(lat) < MAP_HEIGHT).map(([id, lat, lng]) => (
          <g key={id}>
            <circle cx={map.x(lng)} cy={map.y(lat)} r={4} />
            <text x={map.x(lng) + 8} y={map.y(lat) + 4}>{t(`admin.geoMap.city.${id}`)}</text>
          </g>
        ))}
      </g>
      <g aria-hidden="true">
        {zones.map((zone) => <circle className="gm-zone" cx={map.x(zone.longitude)} cy={map.y(zone.latitude)} key={zone.id} r={map.radius(radiusMeters)} />)}
      </g>
      {points.map((item) => {
        const on = item.id === selectedId;
        const cx = map.x(item.longitude);
        const cy = map.y(item.latitude);
        return (
          <g
            aria-label={`${item.workplace?.name ?? t('admin.geoMap.noPlace', 'No workplace')}: ${item.checklistTitle}`}
            aria-pressed={on}
            className={`gm-dot gm-${item.state}${on ? ' gm-on' : ''}`}
            key={item.id}
            onClick={() => onSelect(item.id)}
            onKeyDown={(event) => press(event, item.id)}
            role="button"
            tabIndex={0}
          >
            <circle cx={cx} cy={cy} r={on ? 11 : 7} />
            {on ? <circle className="gm-ring" cx={cx} cy={cy} r={18} /> : null}
          </g>
        );
      })}
    </svg>
  );
}
