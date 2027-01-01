import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreMenu, StatusBadge } from '../../shared/ui.js';
import { BlockAppearance } from '../longread-theme/BlockAppearance.js';
import { BlockToolbar } from './BlockCard.js';
import { BlockFields, hasForm } from './BlockFields.js';
import { CanvasBlockBody } from './CanvasBlockBody.js';
import { menuAction } from './editorButtons.js';
import { SortableRow } from './EditorSort.js';
import { editableBlock, type EditorBlock } from './model.js';
import type { EditorModel } from './useEditorModel.js';

type Props = { m: EditorModel; block: EditorBlock; index: number };

function BlockMenu({ m, block, index }: Props) {
  const { t } = useTranslation();
  const { initial, editor, comments, keeper, chapter, saved } = m;
  const serverId = editor.serverId(block.key);
  return <MoreMenu label={t('longreadCanvas.blockActions', { name: m.label(block) })}>
    {menuAction(t('longread.properties'), () => m.selectBlock(block.key, true))}{initial.longreadId && menuAction(t('longreadComments.block'), () => comments.open(serverId!), !serverId)}{initial.longreadId && menuAction(t('longreadSaved.save'), () => keeper.open(serverId!, m.label(block)), !saved || !serverId)}
    {menuAction(t('longread.up'), () => m.moveBlock(block.key, -1), index === 0)}
    {menuAction(t('longread.down'), () => m.moveBlock(block.key, 1), index === chapter.blocks.length - 1)}
    {menuAction(t(block.hidden ? 'longread.show' : 'longread.hide'), () => m.updateBlock(block.key, (item) => ({ ...item, hidden: !item.hidden })))}
    {menuAction(t('longread.duplicate'), () => m.duplicateBlock(block), m.available < 1)}
    {menuAction(t('longread.delete'), () => m.setRemove({ chapter: chapter.key, block: block.key }))}
  </MoreMenu>;
}

/** The strip over a block: its number, moving, copying and removing it, or who is changing it now. */
function BlockActions({ m, block, index, handle }: Props & { handle: ReactNode }) {
  const { t } = useTranslation();
  const lock = m.blockLock(block.key);
  if (lock) return <div className="lr-block-actions"><StatusBadge>{t('longreadCollaboration.editing', { name: lock.name })}</StatusBadge></div>;
  const open = block.key === m.blockKey;
  return <div className="lr-block-actions">
    <BlockToolbar blockKey={block.key} number={index + 1} name={m.label(block)} handle={handle} selected={open} expanded={m.blockPanelVisible && open}
      first={index === 0} last={index === m.chapter.blocks.length - 1} canCopy={m.available >= 1} onSelect={() => m.selectBlock(block.key, true)} onMove={(delta) => m.moveBlock(block.key, delta)}
      onCopy={() => m.duplicateBlock(block)} onRemove={() => m.setRemove({ chapter: m.chapter.key, block: block.key })}
      badges={<>{block.hidden && <StatusBadge>{t('longread.hidden')}</StatusBadge>}{m.comments.badge(m.editor.serverId(block.key))}</>}
      menu={<BlockMenu m={m} block={block} index={index} />} />
  </div>;
}

/** The fields under the open block for the kinds that are filled in through a form. */
function OpenBlockFields({ m, block }: { m: EditorModel; block: EditorBlock }) {
  const { editor } = m;
  const withForm = hasForm(block.type) || block.type === 'image';
  if (block.key !== m.blockKey || m.blockLock(block.key) || !editableBlock(block) || !withForm) return null;
  const ready = !editor.dirty && editor.status === 'saved' && !m.questionBusy && !m.publishing;
  return <BlockFields block={block} lessonId={m.lessonId} update={(change) => m.updateBlock(block.key, change)}
    exercise={{ ready, revision: editor.revision, adoptRevision: editor.adoptRevision, onBusy: m.setQuestionBusy }} />;
}

export function CanvasBlock({ m, block, index }: Props) {
  const { t } = useTranslation();
  const hold = () => { if (!m.blockLock(block.key) && block.key === m.blockKey) m.presence.edit('block', m.editor.serverId(block.key)); };
  return <SortableRow as="article" itemKey={block.key} className={`lr-block${block.key === m.blockKey && m.blockPanelOpen ? ' lr-selected' : ''}`}
    label={`${index + 1}. ${m.label(block)}`} dragLabel={t('longreadCanvas.dragBlock', { name: m.label(block) })} onMove={m.moveBlock}>{(handle) => <div id={`lr-block-${block.key}`} onFocusCapture={hold}>
      <BlockActions m={m} block={block} index={index} handle={handle} />
      <BlockAppearance settings={block.key === m.blockKey || !editableBlock(block) ? block.settings : undefined}>
        <CanvasBlockBody m={m} block={block} index={index} />
      </BlockAppearance>
      <OpenBlockFields m={m} block={block} />
    </div>}</SortableRow>;
}
