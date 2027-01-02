import { ContinueBlock } from '../longread-progress/CompletionRuntime.js';
import { ExerciseBlock } from '../longread-exercises/ExerciseBlock.js';
import { MediaImage, MediaAttachment, PrintMediaPlaceholder } from '../longread-files/Media.js';
import { MediaPlayer, EmbeddedVideo } from '../longread-media/MediaPlayback.js';
import { VisualBlock } from '../longread-visual/VisualBlocks.js';
import { isVisualType } from '../longread-visual/model.js';
import type { ComponentType, ReactNode } from 'react';
import type { ReaderBlock } from '../../shared/api/longreads.js';
import { compositeTypes } from '../longread-editor/model.js';
import { Composite, type ContentProps } from './CompositeBlock.js';
import { headingId, safeBlock, type SafeBlock } from './model.js';
import { Code, List, Runs, alignStyle, textStyle } from './readerText.js';
import { dividerClass, QuoteAuthor } from './variants.js';

export type BlockContext = Omit<ContentProps, 'blocks' | 'wideChapter' | 'chapterPadding'> & { depth: number; Content: ComponentType<ContentProps> };
type Kind<T extends SafeBlock['type']> = Extract<SafeBlock, { type: T }>;

/** Containers and the blocks that act on their own. */
function renderLive(block: ReaderBlock, index: number, context: BlockContext): ReactNode | undefined {
  const { chapter, allowCopy, navigate, t, depth, inReader, measure, offline, Content } = context;
  if (block.schemaVersion !== 1) return undefined;
  if (compositeTypes.includes(block.type)) return <Composite key={block.id ?? index} {...{ block, chapter, allowCopy, navigate, t, depth, inReader, measure, offline, Content }} />;
  if (block.type === 'continue') return <div className="lr-no-print" key={block.id ?? index}><ContinueBlock blockId={block.id} content={block.content} /></div>;
  if (block.type === 'exercise') return <div className="lr-no-print" key={block.id ?? index}>{offline ? <p role="note">{t('longreadOffline.exercise')}</p> : <ExerciseBlock block={block} />}</div>;
  if (isVisualType(block.type)) return <VisualBlock key={block.id ?? index} type={block.type} blockId={block.id} content={block.content} />;
  return undefined;
}

type Media = Kind<'video' | 'embed' | 'audio' | 'image' | 'attachments'>;
const isMedia = (value: SafeBlock): value is Media => ['video', 'embed', 'audio', 'image', 'attachments'].includes(value.type);

function renderMedia(value: Media, block: ReaderBlock, index: number, { t, offline }: BlockContext) {
  if (value.type === 'video' || value.type === 'embed') return <div key={index}>
    <div className="lr-no-print">{value.type === 'video' ? <MediaPlayer type="video" content={value.content} /> : offline ? <p role="note">{t('longreadOffline.onlineMedia')}</p> : <EmbeddedVideo content={value.content} />}</div>
    <PrintMediaPlaceholder kind="video" caption={value.content.caption} />
  </div>;
  if (value.type === 'audio') return <div key={index} className="lr-no-print"><MediaPlayer type="audio" content={value.content} /></div>;
  if (value.type === 'image') return <MediaImage key={index} image={block.settings?.align ? { ...value.content, align: block.settings.align } : value.content} />;
  return <div className="lr-no-print" key={index}>{value.content.files.map((file) => <MediaAttachment key={file.fileId} {...file} />)}</div>;
}

type Written = Kind<'paragraph' | 'heading' | 'quote' | 'note'>;

function renderWritten(value: Written, block: ReaderBlock, index: number, { chapter, navigate, inReader }: BlockContext) {
  const align = alignStyle(block.settings?.align ?? value.content.align);
  const body = <Runs runs={value.content.runs} navigate={navigate} />;
  if (value.type === 'heading') {
    const level = value.content.level ?? 2;
    const headingLevel = inReader ? Math.max(3, level + 1) : level;
    const Heading = `h${headingLevel}` as 'h1' | 'h2' | 'h3' | 'h4';
    return <Heading key={index} id={headingId(chapter, index)} data-reader-heading={index} tabIndex={-1} style={{ overflowWrap: 'anywhere', scrollMarginTop: 100, ...align }}>{body}</Heading>;
  }
  if (value.type === 'quote') return <blockquote key={index} style={{ ...textStyle, ...align, marginInline: 0, paddingInlineStart: 20, borderInlineStart: '3px solid var(--color-primary)' }}>{body}<QuoteAuthor content={value.content} /></blockquote>;
  if (value.type === 'note') return <aside key={index} role="note" style={{ ...textStyle, ...align, padding: 16, border: '1px solid var(--color-border)', borderRadius: 12 }}>{body}</aside>;
  return <p key={index} style={{ ...textStyle, ...align }}>{body}</p>;
}

export function renderBlock(block: ReaderBlock, index: number, context: BlockContext): ReactNode {
  const live = renderLive(block, index, context);
  if (live !== undefined) return live;
  const { t, allowCopy, navigate } = context;
  const value = safeBlock(block);
  if (block.type === 'animation' || block.type === 'lottie') return <div key={index}><p className="lr-no-print" role="note">{t('longreadReader.unsupported')}</p><PrintMediaPlaceholder kind="animation" /></div>;
  if (!value) return <p key={index} role="note">{t('longreadReader.unsupported')}</p>;
  if (isMedia(value)) return renderMedia(value, block, index, context);
  if (value.type === 'divider') return <hr key={index} className={dividerClass(value.content.style)} />;
  if (value.type === 'code') return <Code key={index} {...value.content} allowCopy={allowCopy} t={t} />;
  if (value.type === 'list') return <div key={index} style={{ ...textStyle, ...alignStyle(block.settings?.align ?? value.content.align) }}><List content={value.content} navigate={navigate} /></div>;
  return renderWritten(value, block, index, context);
}
