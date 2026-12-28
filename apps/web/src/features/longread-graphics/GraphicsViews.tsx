import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadArtwork, LongreadChart, LongreadDiagram, LongreadIconCards } from '@lms/shared/longread-visual';
import { LibraryIconSvg } from './icons.js';
import { plainText, RichText } from '../../shared/RichText.js';
import { Artwork } from './Artwork.js';
import './graphics.css';

/** The eight slices of a circle, in a fixed order that stays apart for colour-blind readers too; the legend names each one. */
const SLICES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
type Item = LongreadChart['items'][number];
const shown = (value: number, unit: string, language: string) => `${new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value)}${unit ? ` ${unit}` : ''}`;

function Bars({ items, format }: { items: Item[]; format: (value: number) => string }) {
  const top = Math.max(...items.map((item) => item.value), 1);
  return <ul className="lg-bars">{items.map((item) => <li key={item.id}>
    <span>{item.label}</span><b>{format(item.value)}</b>
    <i aria-hidden="true" style={{ '--lg-share': `${(item.value / top) * 100}%` } as CSSProperties} />
  </li>)}</ul>;
}

/** A point on the circle of the pie; the angle is a share of the whole turn, from twelve o'clock. */
const at = (share: number) => { const angle = share * 2 * Math.PI - Math.PI / 2; return `${(50 + 48 * Math.cos(angle)).toFixed(3)} ${(50 + 48 * Math.sin(angle)).toFixed(3)}`; };
function Pie({ items, format }: { items: Item[]; format: (value: number) => string }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let done = 0;
  const parts = items.map((item, index) => { const from = done / total; done += item.value; return { item, colour: SLICES[index % SLICES.length]!, from, to: done / total }; });
  return <div className="lg-pie">
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">{parts.filter((part) => part.to > part.from).map((part) => part.to - part.from > 0.9999
      ? <circle key={part.item.id} cx="50" cy="50" r="48" fill={part.colour} />
      : <path key={part.item.id} d={`M50 50L${at(part.from)}A48 48 0 ${part.to - part.from > 0.5 ? 1 : 0} 1 ${at(part.to)}Z`} fill={part.colour} className="lg-slice"><title>{`${part.item.label}: ${format(part.item.value)}`}</title></path>)}</svg>
    <ul>{parts.map((part) => <li key={part.item.id}><i aria-hidden="true" style={{ background: part.colour }} /><span>{part.item.label}</span><b>{format(part.item.value)} · {Math.round((part.to - part.from) * 100)}%</b></li>)}</ul>
  </div>;
}

function Line({ items, format }: { items: Item[]; format: (value: number) => string }) {
  const top = Math.max(...items.map((item) => item.value), 1);
  const points = items.map((item, index) => ({ item, x: 4 + (index * 92) / Math.max(1, items.length - 1), y: 46 - (item.value / top) * 40 }));
  return <div className="lg-line">
    <div className="lg-line__plot">
      <svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M4 46H96" className="lg-axis" />
        <path d={`M${points.map((point) => `${point.x} ${point.y}`).join('L')}`} className="lg-trend" />
      </svg>
      {points.map((point) => <i key={point.item.id} aria-hidden="true" title={`${point.item.label}: ${format(point.item.value)}`} style={{ insetInlineStart: `${point.x}%`, insetBlockStart: `${point.y * 2}%` }} />)}
    </div>
    <ul>{items.map((item) => <li key={item.id}><span>{item.label}</span><b>{format(item.value)}</b></li>)}</ul>
  </div>;
}

const CHARTS = { bar: Bars, pie: Pie, line: Line };
/** Numbers as a picture; every number is also written out, so nothing depends on colour or on hovering. */
export function ChartView({ content }: { content: LongreadChart }) {
  const { t, i18n } = useTranslation();
  const View = CHARTS[content.kind];
  return <figure className="lg-chart" aria-label={content.title || t('longread.types.chart')}>
    {content.title && <figcaption>{content.title}</figcaption>}
    <View items={content.items} format={(value) => shown(value, content.unit, i18n.resolvedLanguage ?? 'en')} />
  </figure>;
}

/** A process, a cycle or a pyramid: an ordered list drawn as a picture, so the order is read aloud as it is seen. */
export function DiagramView({ content }: { content: LongreadDiagram }) {
  const { t } = useTranslation();
  const count = content.items.length;
  return <figure className={`lg-diagram lg-diagram--${content.kind}`}>
    <ol aria-label={t(`longreadGraphics.diagrams.${content.kind}`)}>{content.items.map((item, index) => <li key={item.id} style={{ '--lg-step': `${((index + 1) / count) * 100}%` } as CSSProperties}>
      <div><strong>{item.title}</strong>{item.text && <p>{item.text}</p>}</div>
    </li>)}</ol>
    {content.kind === 'cycle' && <p className="lg-again"><span aria-hidden="true">↻ </span>{t('longreadGraphics.again')}</p>}
  </figure>;
}

export function IconCardsView({ content }: { content: LongreadIconCards }) {
  return <ul className="lg-cards" style={{ '--lg-cols': content.perRow } as CSSProperties}>{content.items.map((item) => <li key={item.id}>
    <span className="lg-icon"><LibraryIconSvg name={item.icon} size={28} /></span>
    <strong>{item.title}</strong>
    {item.text && <p>{item.text}</p>}
  </li>)}</ul>;
}

export function ArtworkView({ content }: { content: LongreadArtwork }) {
  const margin = content.align === 'start' ? '0 auto 0 0' : content.align === 'end' ? '0 0 0 auto' : '0 auto';
  return <figure className="lg-artwork" style={{ width: `${content.width}%`, margin }}>
    <Artwork id={content.art} label={content.alt || undefined} />
    {plainText(content.caption) && <figcaption><RichText value={content.caption} /></figcaption>}
  </figure>;
}
