import { useTranslation } from 'react-i18next';
import type { LongreadImage } from '../../shared/api/longreads.js';
import { MediaImage } from '../longread-files/Media.js';
import { CompositeBlockEditor } from './CompositeBlocks.js';
import { hasForm } from './BlockFields.js';
import { action, focusBlock } from './editorButtons.js';
import { compositeTypes, editableBlock, type EditorBlock } from './model.js';
import { ReadingBlock } from './ReadingBlock.js';
import { RichTextEditor } from './RichTextEditor.js';
import type { EditorModel } from './useEditorModel.js';

type Props = { m: EditorModel; block: EditorBlock; index: number };

const setContent = (m: EditorModel, block: EditorBlock) => (content: Record<string, unknown>) => m.updateBlock(block.key, (item) => ({ ...item, content }));

function CodeBody({ m, block }: Omit<Props, 'index'>) {
  const { t } = useTranslation();
  const copy = () => { (document.getElementById(`code-${block.key}`) as HTMLTextAreaElement | null)?.select(); void navigator.clipboard?.writeText(String(block.content.code ?? '')).catch(() => {}); };
  return <>
    <label htmlFor={`code-${block.key}`}>{t('longread.codeText')}</label>
    <textarea id={`code-${block.key}`} className="lr-code" value={String(block.content.code ?? '')} maxLength={50_000} spellCheck={false} onFocus={() => m.setBlockKey(block.key)} onChange={(event) => m.updateBlock(block.key, (item) => ({ ...item, content: { ...item.content, code: event.target.value } }))} />
    {action(t('longread.copyCode'), copy)}
  </>;
}

/** The open block with its text or picture ready to change. */
function OpenBlock({ m, block, index }: Props) {
  const { t } = useTranslation();
  if (block.type === 'image') return <MediaImage image={{ ...block.content as unknown as LongreadImage, align: block.settings?.align ?? (block.content.align as LongreadImage['align']) }} />;
  if (block.type === 'divider') return <hr />;
  if (block.type === 'code') return <CodeBody m={m} block={block} />;
  if (compositeTypes.includes(block.type)) {
    return <CompositeBlockEditor block={block} lessonId={m.lessonId} t={t} onChange={setContent(m, block)}
      onConvert={(type, content) => m.updateBlock(block.key, (item) => ({ ...item, type, content }))} />;
  }
  return <RichTextEditor key={`${block.key}-${Boolean(block.content.ordered)}`} block={block} t={t}
    onSlash={m.available > 0 ? () => m.openGallery(index + 1) : undefined} onChange={setContent(m, block)} />;
}

export function CanvasBlockBody({ m, block, index }: Props) {
  const { t } = useTranslation();
  if (!editableBlock(block)) return <p>{t('longread.unknownMessage')}</p>;
  const open = block.key === m.blockKey;
  const locked = !!m.blockLock(block.key);
  // A chosen audio, video or embedded video shows its player with its fields below, so the page does not show it twice.
  if (open && !locked && ['audio', 'video', 'embed'].includes(block.type)) return null;
  if (open && !locked && !hasForm(block.type)) return <OpenBlock m={m} block={block} index={index} />;
  return <ReadingBlock block={block} t={t} locked={locked} live={open && hasForm(block.type)} onChange={setContent(m, block)}
    onSelect={() => { m.selectBlock(block.key); if (!hasForm(block.type)) requestAnimationFrame(() => focusBlock(block.key)); }} />;
}
