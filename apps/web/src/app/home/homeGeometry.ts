/** The numbers behind the pictures of the home page. The sizes are those of the reference («эталон»), so the drawings coincide with it. */

const SPARK = { width: 96, height: 30, pad: 3 } as const;
const CHART = { width: 720, height: 250, left: 40, right: 12, top: 14, bottom: 26, ticks: 4, labels: 7 } as const;

const RU_MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'] as const;

const fixed = (value: number) => value.toFixed(1);

/** The line of a sparkline: the smallest value at the bottom, the largest at the top, the days spread over the width. */
export function sparkPoints(values: readonly number[]): Array<[number, number]> {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const last = Math.max(1, values.length - 1);
  return values.map((value, index) => [(index / last) * SPARK.width, SPARK.height - SPARK.pad - ((value - min) / range) * (SPARK.height - SPARK.pad * 2)]);
}

const move = (points: Array<[number, number]>) => points.map(([x, y], index) => `${index ? 'L' : 'M'}${fixed(x)} ${fixed(y)}`).join('');

/** `d` of the line and of the filled area under it (the area closes at the bottom edge). */
export function sparkPaths(values: readonly number[]): { line: string; area: string } {
  const line = move(sparkPoints(values.length > 0 ? values : [0]));
  return { line, area: `${line}L${SPARK.width} ${SPARK.height}L0 ${SPARK.height}Z` };
}

export const SPARK_BOX = { width: SPARK.width, height: SPARK.height } as const;

/** Size of the ring, its circle and the length of the filled arc of `percent` (0..100). */
export function ringArc(percent: number, size = 56): { radius: number; length: number; dash: number } {
  const radius = (size - 8) / 2;
  const length = 2 * Math.PI * radius;
  return { radius, length, dash: (length * Math.min(100, Math.max(0, percent))) / 100 };
}

export type ChartLine = { key: string; color: string; name: string; values: number[] };

/** The top of the scale: the largest value plus a tenth, rounded up to a step of 2 (to 10 above 50). */
export function chartTop(lines: readonly ChartLine[]): number {
  const max = Math.max(1, ...lines.flatMap((line) => line.values));
  const step = max > 50 ? 10 : 2;
  return Math.ceil((max * 1.1) / step) * step || 10;
}

export const CHART_BOX = { width: CHART.width, height: CHART.height, top: CHART.top, bottom: CHART.height - CHART.bottom, left: CHART.left, right: CHART.width - CHART.right } as const;

/** A chart is never stretched more than this; a wider card gets a longer box instead, so the figures stay readable on a wide monitor. */
const MAX_SCALE = 1.6;

/** The width of the chart box for a card `shown` pixels wide. */
export const chartWidth = (shown: number) => Math.max(CHART.width, Math.round(shown / MAX_SCALE));

export const chartX = (index: number, count: number, width: number = CHART.width) => CHART.left + (index / Math.max(1, count - 1)) * (width - CHART.left - CHART.right);
export const chartY = (value: number, top: number) => CHART.top + (1 - value / top) * (CHART.height - CHART.top - CHART.bottom);

/** The horizontal grid: five lines from the bottom (0) to the top of the scale. */
export function chartGrid(top: number): Array<{ y: number; label: string }> {
  return Array.from({ length: CHART.ticks + 1 }, (_, k) => ({ y: chartY((top * k) / CHART.ticks, top), label: String(Math.round((top * k) / CHART.ticks)) }));
}

/** The days that get a label under the axis: every n-th and the last one. */
export function chartLabelIndexes(count: number): number[] {
  const step = Math.ceil(count / CHART.labels);
  return Array.from({ length: count }, (_, index) => index).filter((index) => index % step === 0 || index === count - 1);
}

export function chartPaths(values: readonly number[], top: number, width: number = CHART.width): { line: string; area: string } {
  const count = values.length;
  const line = values.map((value, index) => `${index ? 'L' : 'M'}${fixed(chartX(index, count, width))} ${fixed(chartY(value, top))}`).join('');
  return { line, area: `${line}L${chartX(count - 1, count, width)} ${CHART.height - CHART.bottom}L${chartX(0, count, width)} ${CHART.height - CHART.bottom}Z` };
}

/** «ноя»: three letters of the month. Russian months are cut as in the reference, other languages use the system short month. */
export function monthShort(date: Date, lang: string): string {
  return lang.startsWith('ru') ? RU_MONTHS[date.getUTCMonth()]! : new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' }).format(date);
}

/** «16 ноя» / «Nov 16»: the day and the short month. */
export function dayMonth(date: Date, lang: string): string {
  if (lang.startsWith('ru')) return `${date.getUTCDate()} ${monthShort(date, lang)}`;
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

/** The day under the pointer: the nearest of `count` days to the pointer at `px` (in the units of the chart box). */
export function chartIndexAt(px: number, count: number, width: number = CHART.width): number {
  const raw = Math.round(((px - CHART.left) / (width - CHART.left - CHART.right)) * (count - 1));
  return Math.min(Math.max(raw, 0), count - 1);
}
