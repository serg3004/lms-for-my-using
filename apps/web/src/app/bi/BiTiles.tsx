import { useTranslation } from 'react-i18next';

import type { BiSummary } from '../../shared/api/adminHome.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';

type Tone = 'info' | 'bad' | 'ok';

/** One number of «Единый дашборд»: an icon, the value and what it counts. Problem counters are red while there is a problem and green when there is none. */
function Tile({ icon, label, tone, value }: { icon: LineIconName; label: string; tone: Tone; value: number | string }) {
  return (
    <div className={`bi-tile bi-tile--${tone}`}>
      <span aria-hidden="true"><LineIcon name={icon} size={20} /></span>
      <b>{value}</b>
      <small>{label}</small>
    </div>
  );
}

const problem = (count: number): Tone => (count > 0 ? 'bad' : 'ok');

/** Two rows of four: learning and checks first, then reading, certificates and people. */
export function BiTiles({ tiles }: { tiles: BiSummary['tiles'] }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="bi-tiles">
        <Tile icon="chart" label={t('admin.bi.tile.completion', 'Training completion')} tone="info" value={`${tiles.completion}%`} />
        <Tile icon="alert" label={t('admin.bi.tile.overdue', 'Overdue assignments')} tone={problem(tiles.overdue)} value={tiles.overdue} />
        <Tile icon="check" label={t('admin.bi.tile.checksClean', 'Checks without remarks')} tone="info" value={tiles.checksClean === null ? '—' : `${tiles.checksClean}%`} />
        <Tile icon="flag" label={t('admin.bi.tile.violations', 'Violations in checks')} tone={problem(tiles.checksViolations)} value={tiles.checksViolations} />
      </div>
      <div className="bi-tiles">
        <Tile icon="map" label={t('admin.bi.tile.outOfZone', 'Outside the workplace zone')} tone={problem(tiles.outOfZone)} value={tiles.outOfZone} />
        <Tile icon="book" label={t('admin.bi.tile.readings', 'Longread readings')} tone="info" value={tiles.readings} />
        <Tile icon="award" label={t('admin.bi.tile.certificates', 'Certificates')} tone="info" value={tiles.certificates} />
        <Tile icon="users" label={t('admin.bi.tile.employees', 'Employees')} tone="info" value={tiles.employees} />
      </div>
    </>
  );
}

const PALETTE = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#64748b'];

/** «Выполнение по подразделениям»: up to six bars, each in its own colour; the longest is the best department. */
export function BiDepartments({ departments }: { departments: BiSummary['departments'] }) {
  const { t } = useTranslation();
  const shown = departments.slice(0, 6);
  const best = Math.max(1, ...shown.map((item) => item.percent));
  return (
    <section aria-labelledby="bi-departments" className="hd-card">
      <div className="hd-card__head"><h2 className="hd-card__title" id="bi-departments">{t('admin.bi.departments', 'Completion by department')}</h2></div>
      <div className="hd-card__body">
        {shown.length === 0 ? <p className="hm-muted">{t('admin.bi.noDepartments', 'No data yet.')}</p> : (
          <div className="bi-bars">
            {shown.map((item, index) => (
              <div className="bi-bars__row" key={item.id}>
                <span title={item.name}>{item.name}</span>
                <span aria-hidden="true" className="bi-bars__track"><i style={{ width: `${Math.max(2, (item.percent / best) * 100)}%`, background: PALETTE[index % PALETTE.length] }} /></span>
                <b>{item.percent}%</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
