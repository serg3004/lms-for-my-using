import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Board, OverviewResponse } from '../../shared/api/analytics.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { movePanel, PANELS, panelOrder, resetBoard, resizePanel, sizeOf, SIZES, stepPanel, togglePanel, type PanelId } from './boards.js';
import { panelContent } from './panelContent.js';

/** The box of «Настройка дашборда»: which cards are shown and the way back to the standard layout. */
export function EditPanel({ board, onChange }: { board: Board; onChange: (board: Board) => void }) {
  const { t } = useTranslation();
  return (
    <section className="an-card an-edit">
      <p><b>{t('analytics.edit.title')}</b> {t('analytics.edit.text')}</p>
      <div>
        {PANELS.map((id) => (
          <label key={id}>
            <input checked={!board.hidden.includes(id)} onChange={() => onChange(togglePanel(board, id))} type="checkbox" /> {t(`analytics.panel.${id}`)}
          </label>
        ))}
      </div>
      <Button onClick={() => onChange(resetBoard(board))} size="sm" type="button" variant="secondary"><LineIcon name="refresh" size={14} /> {t('analytics.edit.reset')}</Button>
    </section>
  );
}

function CardControls({ board, id, onChange }: { board: Board; id: PanelId; onChange: (board: Board) => void }) {
  const { t } = useTranslation();
  const hidden = board.hidden.includes(id);
  return (
    <span className="an-ctl">
      <button aria-label={t('analytics.edit.earlier')} className="an-ctl__back" onClick={() => onChange(stepPanel(board, id, -1))} type="button"><LineIcon name="chevronRight" size={16} /></button>
      <button aria-label={t('analytics.edit.later')} onClick={() => onChange(stepPanel(board, id, 1))} type="button"><LineIcon name="chevronRight" size={16} /></button>
      {SIZES.map((size) => (
        <button aria-label={t('analytics.edit.size', { size: size.toUpperCase() })} aria-pressed={sizeOf(board, id) === size} key={size} onClick={() => onChange(resizePanel(board, id, size))} type="button">{size.toUpperCase()}</button>
      ))}
      <button aria-label={hidden ? t('analytics.edit.show') : t('analytics.edit.hide')} onClick={() => onChange(togglePanel(board, id))} type="button"><LineIcon name={hidden ? 'eye' : 'x'} size={16} /></button>
    </span>
  );
}

type Props = { board: Board; data: OverviewResponse; editing: boolean; onChange: (board: Board) => void };

/** The cards of a dashboard; while it is edited they can be dragged, resized and hidden. */
export function DashboardGrid({ board, data, editing, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const [dragged, setDragged] = useState<PanelId | null>(null);
  const [over, setOver] = useState<PanelId | null>(null);
  const end = () => { setDragged(null); setOver(null); };
  return (
    <div className={editing ? 'an-grid is-editing' : 'an-grid'}>
      {panelOrder(board).filter((id) => editing || !board.hidden.includes(id)).map((id) => {
        const hidden = board.hidden.includes(id);
        return (
          <section
            className={['an-card an-panel', `is-${sizeOf(board, id)}`, hidden ? 'is-off' : '', dragged === id ? 'is-dragging' : '', over === id && dragged !== id ? 'is-over' : ''].filter(Boolean).join(' ')}
            draggable={editing}
            key={id}
            onDragEnd={end}
            onDragOver={(event) => { if (editing && dragged) { event.preventDefault(); setOver(id); } }}
            onDragStart={(event) => { setDragged(id); event.dataTransfer?.setData('text/plain', id); }}
            onDrop={(event) => { if (!editing || !dragged) return; event.preventDefault(); onChange(movePanel(board, dragged, id)); end(); }}
          >
            <header>
              <h2>{editing && <span aria-hidden="true" title={t('analytics.edit.drag')}>⠿</span>}{t(`analytics.panel.${id}`)}</h2>
              {editing && <CardControls board={board} id={id} onChange={onChange} />}
            </header>
            <div>{hidden ? <p className="an-empty">{t('analytics.edit.hidden')}</p> : panelContent(id, { data, t, language: i18n.language })}</div>
          </section>
        );
      })}
    </div>
  );
}
