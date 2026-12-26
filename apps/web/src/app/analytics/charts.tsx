import { useTranslation } from 'react-i18next';

/** Stage 28.6: the small charts of the reference, drawn with plain boxes and SVG (no chart library). */
const PALETTE = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#64748b'];

export type Bar = { key: string; label: string; value: number; color?: string };

export function HBars({ items, unit = '' }: { items: Bar[]; unit?: string }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0) return <p className="an-empty">{t('analytics.noData')}</p>;
  return (
    <ul className="an-hb">
      {items.map((item, index) => (
        <li key={item.key}>
          <span title={item.label}>{item.label}</span>
          <span aria-hidden="true"><i style={{ width: `${Math.max(2, (item.value / max) * 100)}%`, background: item.color ?? PALETTE[index % PALETTE.length] }} /></span>
          <b>{item.value}{unit}</b>
        </li>
      ))}
    </ul>
  );
}

export function VBars({ items, unit = '' }: { items: Bar[]; unit?: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="an-vb" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(40px, 1fr))` }}>
      {items.map((item, index) => (
        <li key={item.key}>
          <b>{item.value}{unit}</b>
          <i aria-hidden="true" style={{ height: `${Math.max(3, (item.value / max) * 180)}px`, background: PALETTE[index % PALETTE.length] }} />
          <span title={item.label}>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** A ring with its list; with `unit` the values are shares and are not added up in the middle. */
export function Donut({ items, label, unit = '' }: { items: Bar[]; label: string; unit?: string }) {
  const { t } = useTranslation();
  const total = items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const length = 2 * Math.PI * 70;
  let offset = 0;
  return (
    <div className="an-donut">
      <svg aria-label={label} role="img" viewBox="0 0 200 200">
        {items.map((item, index) => {
          const dash = (Math.max(0, item.value) / (total || 1)) * length;
          const circle = <circle cx="100" cy="100" fill="none" key={item.key} r="70" stroke={item.color ?? PALETTE[index % PALETTE.length]} strokeDasharray={`${dash} ${length - dash}`} strokeDashoffset={-offset} strokeWidth="30" transform="rotate(-90 100 100)" />;
          offset += dash;
          return circle;
        })}
        {unit === '' && <>
          <text className="an-donut__total" textAnchor="middle" x="100" y="100">{total}</text>
          <text className="an-donut__word" textAnchor="middle" x="100" y="120">{t('analytics.total')}</text>
        </>}
      </svg>
      <ul>
        {items.map((item, index) => (
          <li key={item.key}>
            <i aria-hidden="true" style={{ background: item.color ?? PALETTE[index % PALETTE.length] }} />
            <span>{item.label}</span>
            <b>{item.value}{unit}</b>
            <em>{unit === '' && total > 0 ? `${Math.round((Math.max(0, item.value) / total) * 100)}%` : ''}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A line over labelled points with the value of each point readable by a screen reader. */
export function LineChart({ points, label, unit = '' }: { points: Array<{ key: string; label: string; value: number }>; label: string; unit?: string }) {
  const width = 640;
  const height = 200;
  const max = Math.max(1, ...points.map((point) => point.value));
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const at = (index: number, value: number) => `${Math.round(index * step)},${Math.round(height - (value / max) * (height - 16) - 8)}`;
  const line = points.map((point, index) => at(index, point.value)).join(' ');
  const every = Math.max(1, Math.ceil(points.length / 7));
  return (
    <figure className="an-line">
      <svg aria-label={`${label}: ${points.map((point) => `${point.label} ${point.value}${unit}`).join(', ')}`} preserveAspectRatio="none" role="img" viewBox={`0 0 ${width} ${height}`}>
        {[0.25, 0.5, 0.75].map((part) => <line className="an-line__grid" key={part} x1="0" x2={width} y1={height * part} y2={height * part} />)}
        <polygon className="an-line__area" points={`0,${height} ${line} ${width},${height}`} />
        <polyline className="an-line__stroke" points={line} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption aria-hidden="true">{points.filter((_, index) => index % every === 0).map((point) => <span key={point.key}>{point.label}</span>)}</figcaption>
    </figure>
  );
}

/** The table of two groupings: the darker the cell, the higher the value; a dot means no data. */
export function HeatTable({ cols, rows, label }: { cols: string[]; rows: Array<{ key: string; cells: Array<number | null> }>; label: string }) {
  const max = Math.max(1, ...rows.flatMap((row) => row.cells.map((cell) => cell ?? 0)));
  return (
    <div className="an-heat">
      <table aria-label={label}>
        <thead><tr><td />{cols.map((col) => <th key={col} scope="col" title={col}>{col.length > 16 ? `${col.slice(0, 15)}…` : col}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.key}</th>
              {row.cells.map((value, index) => (
                <td className={value !== null && value / max > 0.55 ? 'is-dark' : undefined} key={cols[index]} style={value === null ? undefined : { background: `color-mix(in srgb, var(--color-primary) ${Math.round(8 + (value / max) * 72)}%, var(--color-surface))` }}>{value ?? '·'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
