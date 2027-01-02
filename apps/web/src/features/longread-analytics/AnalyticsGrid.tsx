import { useRef, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { CardSize, DashboardCard, LongreadOverview } from '../../shared/api/longreadOverview.js';
import { CardBody, cardTitle } from './AnalyticsCards.js';

const SIZES: CardSize[] = ['s', 'm', 'l'];

type Props = { data: LongreadOverview; shown: DashboardCard[]; editing: boolean; onMove: (from: number, to: number) => void; onPatch: (index: number, change: Partial<DashboardCard>) => void };

/** The cards of the current dashboard; in the layout mode they are dragged or moved with the arrows, sized and hidden. */
export function AnalyticsGrid({ data, shown, editing, onMove, onPatch }: Props) {
  const { t } = useTranslation();
  const dragFrom = useRef<number | null>(null);

  function onDrop(event: DragEvent<HTMLElement>, to: number) {
    event.preventDefault();
    if (dragFrom.current !== null) onMove(dragFrom.current, to);
    dragFrom.current = null;
  }

  return <div className="lra-grid">
    {shown.map((card, index) => card.hidden && !editing ? null : (
      <section aria-label={cardTitle(t, card.id)} className={`lra-card lra-card--${card.size}${card.hidden ? ' lra-card--hidden' : ''}${editing ? ' lra-card--editing' : ''}`} key={card.id}
        draggable={editing} onDragOver={editing ? (event) => event.preventDefault() : undefined} onDragStart={editing ? () => { dragFrom.current = index; } : undefined} onDrop={editing ? (event) => onDrop(event, index) : undefined}>
        <header className="lra-card__head">
          <h2>{cardTitle(t, card.id)}</h2>
          {editing && <div className="lra-card__tools">
            <button aria-label={t('longreadLibraryAnalytics.moveEarlier', 'Move earlier: {{title}}', { title: cardTitle(t, card.id) })} disabled={index === 0} onClick={() => onMove(index, index - 1)} type="button">↑</button>
            <button aria-label={t('longreadLibraryAnalytics.moveLater', 'Move later: {{title}}', { title: cardTitle(t, card.id) })} disabled={index === shown.length - 1} onClick={() => onMove(index, index + 1)} type="button">↓</button>
            <span aria-label={t('longreadLibraryAnalytics.size', 'Size: {{title}}', { title: cardTitle(t, card.id) })} className="lra-sizes" role="group">
              {SIZES.map((size) => <button aria-pressed={card.size === size} key={size} onClick={() => onPatch(index, { size })} type="button">{size.toUpperCase()}</button>)}
            </span>
            <label className="lra-hide"><input checked={card.hidden} onChange={(event) => onPatch(index, { hidden: event.target.checked })} type="checkbox" />{t('longreadLibraryAnalytics.hide', 'Hide')}</label>
          </div>}
        </header>
        <div className="lra-card__body"><CardBody data={data} id={card.id} /></div>
      </section>
    ))}
  </div>;
}
