import { useEffect, useRef, useState, type RefObject } from 'react';

import { CHART_BOX, chartGrid, chartIndexAt, chartLabelIndexes, chartPaths, chartTop, chartWidth, chartX, chartY, dayMonth, ringArc, SPARK_BOX, sparkPaths, type ChartLine } from './homeGeometry.js';

/** A small line of the last days (inline SVG, no library); the colour is the card's. */
export function KpiSpark({ values, color, label }: { values: readonly number[]; color: string; label: string }) {
  const { line, area } = sparkPaths(values);
  return (
    <svg aria-label={label} className="hd-spark" height={SPARK_BOX.height} role="img" viewBox={`0 0 ${SPARK_BOX.width} ${SPARK_BOX.height}`} width={SPARK_BOX.width}>
      <path d={area} fill={color} opacity=".12" />
      <path d={line} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
  );
}

/** A ring: `percent` of 100 in the colour of the card, with `text` in the middle. */
export function KpiRing({ percent, color, text, label }: { percent: number; color: string; text: string; label: string }) {
  const size = 56;
  const { radius, length, dash } = ringArc(percent, size);
  const centre = size / 2;
  return (
    <svg aria-label={label} className="hd-ring" height={size} role="img" viewBox={`0 0 ${size} ${size}`} width={size}>
      <circle cx={centre} cy={centre} fill="none" r={radius} stroke="var(--color-surface-secondary)" strokeWidth="8" />
      <circle cx={centre} cy={centre} fill="none" r={radius} stroke={color} strokeDasharray={`${dash.toFixed(1)} ${length.toFixed(1)}`} strokeLinecap="round" strokeWidth="8" transform={`rotate(-90 ${centre} ${centre})`} />
      <text className="hd-ring__text" dominantBaseline="central" textAnchor="middle" x="50%" y="50%">{text}</text>
    </svg>
  );
}

/** The width of the chart box that fits the card: it follows the card when the window changes. */
function useChartWidth(card: RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState<number>(CHART_BOX.width);
  useEffect(() => {
    const node = card.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setWidth(chartWidth(node.clientWidth)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [card]);
  return width;
}

type ChartProps = { label: string; lang: string; dates: readonly string[]; lines: ChartLine[] };

/** The chart of the period: a line and an area for every series over one scale, a crosshair with a tooltip under the pointer. */
export function ProgressChart({ label, lang, dates, lines }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const width = useChartWidth(card);
  const right = width - (CHART_BOX.width - CHART_BOX.right);
  const count = dates.length;
  const top = chartTop(lines);
  const day = (index: number) => new Date(`${dates[index] ?? dates[0] ?? '1970-01-01'}T00:00:00Z`);
  const tooltipLeft = hover === null ? 0 : Math.min(Math.max(((chartX(hover, count, width) / width) * 100), 0), 100);
  return (
    <div className="hd-chart" ref={card} onPointerLeave={() => setHover(null)} onPointerMove={(event) => {
      const box = event.currentTarget.getBoundingClientRect();
      setHover(chartIndexAt(((event.clientX - box.left) / box.width) * width, count, width));
    }}>
      <svg aria-label={label} className="hd-chart__svg" preserveAspectRatio="none" role="img" viewBox={`0 0 ${width} ${CHART_BOX.height}`}>
        {chartGrid(top).map((tick) => (
          <g key={tick.y}>
            <line className="hd-chart__grid" x1={CHART_BOX.left} x2={right} y1={tick.y} y2={tick.y} />
            <text className="hd-chart__axis" dominantBaseline="central" textAnchor="end" x={CHART_BOX.left - 8} y={tick.y}>{tick.label}</text>
          </g>
        ))}
        {chartLabelIndexes(count).map((index) => <text className="hd-chart__axis" key={index} textAnchor="middle" x={chartX(index, count, width)} y={CHART_BOX.height - 6}>{dayMonth(day(index), lang)}</text>)}
        {lines.map((line) => {
          const { line: stroke, area } = chartPaths(line.values, top, width);
          return (
            <g key={line.key}>
              <path d={area} fill={line.color} opacity=".10" />
              <path d={stroke} fill="none" stroke={line.color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
            </g>
          );
        })}
        {hover !== null && <line className="hd-chart__cross" x1={chartX(hover, count, width)} x2={chartX(hover, count, width)} y1={CHART_BOX.top} y2={CHART_BOX.bottom} />}
        {hover !== null && lines.map((line) => <circle cx={chartX(hover, count, width)} cy={chartY(line.values[hover] ?? 0, top)} fill={line.color} key={line.key} r="4.5" stroke="var(--color-surface)" strokeWidth="2" />)}
      </svg>
      {hover !== null && (
        <div className="hd-chart__tip" style={{ left: `min(max(calc(${tooltipLeft}% + 12px), 0px), calc(100% - 170px))` }}>
          <b>{new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day(hover))}</b>
          {lines.map((line) => <span key={line.key}><i style={{ background: line.color }} />{line.name}: <b>{line.values[hover] ?? 0}</b></span>)}
        </div>
      )}
    </div>
  );
}
