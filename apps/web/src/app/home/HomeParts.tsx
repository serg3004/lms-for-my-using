import { formatDate } from '../../shared/formatDate.js';
import { heatLevel, linePoints } from './model.js';
import type { AdminHome } from '../../shared/api/adminHome.js';

/** A small line of the last days (inline SVG, no library). */
export function Spark({ line, label }: { line: number[]; label: string }) {
  const max = Math.max(1, ...line);
  return (
    <svg aria-label={label} className="hm-spark" preserveAspectRatio="none" role="img" viewBox="0 0 120 32">
      <polyline className="hm-spark__line" fill="none" points={linePoints(line, 120, 32, max, 3)} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A ring of a share: `value` of 100 in the accent colour. */
export function Ring({ value, label }: { value: number; label: string }) {
  const radius = 15;
  const length = 2 * Math.PI * radius;
  const dash = (Math.min(100, Math.max(0, value)) / 100) * length;
  return (
    <svg aria-label={label} className="hm-ring" role="img" viewBox="0 0 40 40">
      <circle className="hm-ring__track" cx="20" cy="20" fill="none" r={radius} strokeWidth="5" />
      <circle className="hm-ring__value" cx="20" cy="20" fill="none" r={radius} strokeDasharray={`${dash} ${length - dash}`} strokeLinecap="round" strokeWidth="5" transform="rotate(-90 20 20)" />
    </svg>
  );
}

type Chart = { key: 'completions' | 'assignments'; points: AdminHome['series']['completions'] };

/** The chart of the period: one or two lines over a shared scale, a table under it for readers who cannot see the picture. */
export function AreaChart({ lines, label, lang, names }: { lines: Chart[]; label: string; lang: string; names: Record<Chart['key'], string> }) {
  const width = 640;
  const height = 200;
  const max = Math.max(1, ...lines.flatMap((line) => line.points.map((point) => point.value)));
  const first = lines[0]?.points ?? [];
  return (
    <figure className="hm-chart">
      <svg aria-label={label} className="hm-chart__svg" preserveAspectRatio="none" role="img" viewBox={`0 0 ${width} ${height}`}>
        {[0.25, 0.5, 0.75].map((share) => <line className="hm-chart__grid" key={share} x1="0" x2={width} y1={Math.round(height * share)} y2={Math.round(height * share)} />)}
        {lines.map((line) => {
          const points = linePoints(line.points.map((point) => point.value), width, height, max, 8);
          return (
            <g className={`hm-chart__${line.key}`} key={line.key}>
              {line.points.length > 0 && <polygon className="hm-chart__area" points={`0,${height} ${points} ${width},${height}`} />}
              <polyline className="hm-chart__line" fill="none" points={points} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span>{first[0] ? formatDate(first[0].date, lang) : ''}</span>
        <span className="hm-chart__legend">
          {lines.map((line) => <span key={line.key}><i className={`hm-dot hm-dot--${line.key}`} />{names[line.key]}: <b>{line.points.reduce((sum, point) => sum + point.value, 0)}</b></span>)}
        </span>
        <span>{first.length > 0 ? formatDate(first[first.length - 1]!.date, lang) : ''}</span>
      </figcaption>
    </figure>
  );
}

/** Departments × courses: the average progress of the people, as a coloured table (the number is always written). */
export function HeatTable({ heat, empty }: { heat: AdminHome['heatmap']; empty: string }) {
  if (heat.departments.length === 0 || heat.courses.length === 0) return <p className="hm-muted">{empty}</p>;
  return (
    <div className="hm-heat-wrap">
      <table className="hm-heat">
        <thead>
          <tr>
            <td />
            {heat.courses.map((course) => <th key={course.id} scope="col" title={course.title}>{course.title}</th>)}
          </tr>
        </thead>
        <tbody>
          {heat.departments.map((department, row) => (
            <tr key={department.id}>
              <th scope="row">{department.name}</th>
              {heat.courses.map((course, column) => {
                const value = heat.cells[row]?.[column] ?? null;
                return <td className={`hm-heat__cell hm-heat__cell--${heatLevel(value) ?? 'none'}`} key={course.id}>{value === null ? '—' : `${value}%`}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
