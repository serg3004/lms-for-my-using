import { useTranslation } from 'react-i18next';

import { StatusBadge } from '../../shared/ui.js';
import { StudioAddPanel } from '../studio/StudioAddPanel.js';
import { createBlock } from './BlockGallery.js';
import { EditorSort, SortableRow } from './EditorSort.js';
import type { AddableBlockType, EditorBlock, EditorChapter } from './model.js';

const frequent: AddableBlockType[] = ['paragraph', 'heading', 'image', 'exercise', 'animation', 'flashcards'];

type Props = {
  chapters: EditorChapter[];
  chapter: EditorChapter;
  blockKey: string | null;
  /** The name of the colleague who edits this chapter, if any. */
  editorOf: (key: string) => string | undefined;
  canDuplicate: boolean;
  canAddBlock: boolean;
  onOpen: (chapter: EditorChapter) => void;
  onMove: (key: string, destination: number | string) => void;
  onAddChapter: (chapter: EditorChapter) => void;
  onDuplicate: () => void;
  onToggleHidden: () => void;
  onDelete: () => void;
  onAddBlock: () => void;
  onQuickAdd: (block: EditorBlock) => void;
  onSelectBlock: (key: string) => void;
};

/** The left panel of the longread editor: add a block, the structure of the chapter and the chapters themselves. */
export function ChapterNav(props: Props) {
  const { t } = useTranslation();
  const { chapters, chapter, editorOf } = props;
  const locked = editorOf(chapter.key) !== undefined;
  const button = (label: string, click: () => void, disabled: boolean) => <button className="admin-btn admin-btn--secondary" type="button" disabled={disabled} onClick={click}>{label}</button>;
  return <nav className="lr-chapter-nav" aria-label={t('longread.chapters')}>
    <StudioAddPanel addLabel={t('studio.addBlock')} disabled={!props.canAddBlock || locked} onAdd={props.onAddBlock}
      quick={frequent.map((type) => ({ key: type, label: t(`longread.types.${type}`), onClick: () => props.onQuickAdd(createBlock(type, t)) }))}
      structure={chapter.blocks.map((block) => ({ key: block.key, label: block.title || t(`longread.types.${block.type}`), current: block.key === props.blockKey, onSelect: () => props.onSelectBlock(block.key) }))} />
    <h2>{t('longread.chapters')}</h2>
    <EditorSort items={chapters} onMove={props.onMove}>
      <ol className="lr-chapters">{chapters.map((item, index) => <SortableRow as="li" key={item.key} itemKey={item.key} className="lr-chapter-row"
        label={t('longreadCanvas.dragChapter', { name: item.title || t('longread.untitled') })} onMove={props.onMove}>{(handle) => <>
        <button className="ds-button ds-button--text lr-chapter-link" type="button" aria-current={item.key === chapter.key ? 'true' : undefined}
          title={item.title || t('longread.untitled')} onClick={() => props.onOpen(item)}>
          <span>{index + 1}. {item.title || t('longread.untitled')}{item.hidden ? ` · ${t('longread.hidden')}` : ''}</span>
        </button>
        {editorOf(item.key) !== undefined && <StatusBadge>{t('longreadCollaboration.editing', { name: editorOf(item.key) })}</StatusBadge>}
        {handle}
      </>}</SortableRow>)}</ol>
    </EditorSort>
    {button(t('longread.addChapter'), () => props.onAddChapter({ key: crypto.randomUUID(), title: t('longread.newChapter', { number: chapters.length + 1 }), hidden: false, blocks: [] }), chapters.length >= 200)}
    <div className="lr-chapter-tools">
      {button(t('longreadPanel.chapterCopy'), props.onDuplicate, !props.canDuplicate || locked)}
      {button(t(chapter.hidden ? 'longread.show' : 'longread.hide'), props.onToggleHidden, locked)}
      <button className="admin-btn admin-btn--danger" type="button" disabled={chapters.length === 1 || locked} onClick={props.onDelete}>{t('longread.delete')}</button>
    </div>
    <p className="lr-chapter-hint">{t('longreadPanel.orderHint')}</p>
  </nav>;
}
