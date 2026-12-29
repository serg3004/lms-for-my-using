import type { TFunction } from 'i18next';
import { MarkPlacer } from '../longread-visual/MarkPlacer.js';
import { PageBlock } from './BlockGallery.js';
import type { EditorBlock } from './model.js';

const TEXT_BLOCKS = ['paragraph', 'heading', 'list', 'quote', 'note', 'divider', 'table'];

/** A block of the page as the reader will see it. A chosen block whose fields are in the side panel works right on the page:
 *  cards turn over, a scenario plays, marks are put on a picture. */
export function ReadingBlock({ block, locked, live, t, onSelect, onChange }: {
  block: EditorBlock; locked: boolean; live: boolean; t: TFunction; onSelect: () => void; onChange: (content: Record<string, unknown>) => void;
}) {
  const working = live && !locked;
  return <div className="lr-block-reading">
    {working && block.type === 'markedimage' ? <MarkPlacer content={block.content} onChange={onChange} />
      : <div inert={!working && !TEXT_BLOCKS.includes(block.type)}><PageBlock block={block} t={t} /></div>}
    {!locked && !working && <button className="lr-edit-hit" type="button" tabIndex={-1} aria-hidden="true" onClick={onSelect} />}
    {working && <small className="lr-block-hint">{t(block.type === 'markedimage' ? 'longreadVisual.placeHint' : 'longreadPanel.settingsAside')}</small>}
  </div>;
}
