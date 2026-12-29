import { longreadSectionSchema } from '@lms/shared/longread-theme';
import { SectionBlock } from './SectionBlock.js';
import { BlockAppearance } from '../longread-theme/BlockAppearance.js';
import { ContinueBlock } from '../longread-progress/CompletionRuntime.js';
import { ExerciseBlock } from '../longread-exercises/ExerciseBlock.js';
import { MediaImage, MediaAttachment, PrintMediaPlaceholder } from '../longread-files/Media.js';
import { MediaPlayer, EmbeddedVideo } from '../longread-media/MediaPlayback.js';
import { VisualBlock } from '../longread-visual/VisualBlocks.js';
import { isVisualType } from '../longread-visual/model.js';
import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { ReaderBlock } from '../../shared/api/longreads.js';
import { compositeTypes, type Run } from '../longread-editor/model.js';
import { MAX_CONTAINER_DEPTH, MAX_ITEMS, MAX_SLOT_BLOCKS, tableValid, type ColumnsContent, type ItemsContent, type TableContent } from '../longread-editor/composite.js';
import { Tabs } from '../../shared/ui.js';
import { Terms } from '../../shared/terms.js';
import { headingId, runsValid, safeBlock, type ListContent } from './model.js';
import { isMarkable, MarkableBlock } from './ReaderTools.js';
import { dividerClass, markerClass, QuoteAuthor } from './variants.js';

export const chapterColumn: CSSProperties = { maxInlineSize: 'var(--lr-reading-width, 68ch)', marginInline: 'auto' };
const textStyle: CSSProperties = { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', lineHeight: 'var(--lr-line-height, 1.8)' };
const alignStyle = (align?: string): CSSProperties => align ? { textAlign: align as CSSProperties['textAlign'] } : {};
function Runs({ runs, navigate }: { runs: Run[]; navigate: (chapter: string) => void }) {
  return <>{runs.map((run, index) => {
    // A link is pressed to follow it, so its words are not explained.
    let node: ReactNode = run.href ? run.text : <Terms text={run.text} />;
    if (run.color || run.size || run.uppercase) node = <span style={{ color: run.color, fontSize: run.size, textTransform: run.uppercase ? 'uppercase' : undefined }}>{node}</span>;
    if (run.bold) node = <strong>{node}</strong>;
    if (run.italic) node = <em>{node}</em>;
    if (run.underline) node = <u>{node}</u>;
    if (run.code) node = <code dir="ltr">{node}</code>;
    if (run.href) {
      const href = run.href;
      node = <a href={href} rel="noopener noreferrer" onClick={href.startsWith('#') ? (event) => { event.preventDefault(); navigate(href.slice(1)); } : undefined}><bdi>{node}</bdi></a>;
    }
    return <span key={index}>{node}</span>;
  })}</>;
}
function List({ content, navigate }: { content: ListContent; navigate: (chapter: string) => void }) {
  let position = 0;
  function render(level: number): ReactNode {
    const children: ReactNode[] = [];
    while (position < content.items.length && content.items[position]!.level === level) {
      const index = position++, item = content.items[index]!;
      const nested = (content.items[position]?.level ?? 0) > level ? render(level + 1) : null;
      children.push(<li key={index}><Runs runs={item.runs} navigate={navigate} />{nested}</li>);
    }
    return content.ordered ? <ol style={{ paddingInlineStart: 24 }}>{children}</ol> : <ul className={markerClass(content.marker)} style={{ paddingInlineStart: 24 }}>{children}</ul>;
  }
  return render(1);
}
function Code({ code, language, allowCopy, t }: { code: string; language: string; allowCopy: boolean; t: TFunction }) {
  const ref = useRef<HTMLElement>(null); const [copied, setCopied] = useState(false); const id = useId();
  return <section aria-labelledby={id}>
    <div id={id}>{t('longreadReader.code')} · <bdi dir="ltr">{language}</bdi></div>
    <pre dir="ltr" tabIndex={0} style={{ maxWidth: '100%', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', padding: 16, background: 'var(--color-background)', borderRadius: 8 }}><code ref={ref}>{code}</code></pre>
    {allowCopy && <button className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} type="button" onClick={() => {
      if (ref.current) { const range = document.createRange(); range.selectNodeContents(ref.current); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range); }
      void navigator.clipboard?.writeText(code).then(() => setCopied(true)).catch(() => setCopied(false));
    }}>{t('longread.copyCode')}</button>}
    {copied && <p className="lr-no-print" role="status">{t('longread.copied')}</p>}
  </section>;
}
type ContentProps = { blocks: ReaderBlock[]; chapter: string; allowCopy: boolean; navigate: (chapter: string) => void; t: TFunction; depth?: number; inReader?: boolean; wideChapter?: boolean; chapterPadding?: boolean; measure?: boolean; offline?: boolean };
type CompositeProps = Omit<ContentProps, 'blocks'> & { block: ReaderBlock; depth: number };

function Composite({ block, depth, ...props }: CompositeProps) {
  const { t, navigate } = props;
  const id = useId();
  const [active, setActive] = useState<string>();
  const unsupported = <p role="note">{t('longreadReader.unsupported')}</p>;
  const content = block.content;
  if (!content || typeof content !== 'object') return unsupported;
  if (block.type === 'table') {
    const table = content as TableContent;
    if (!Array.isArray(table.rows) || !table.rows.every((row) => Array.isArray(row?.cells) && row.cells.every((cell) =>
      cell && Number.isInteger(cell.colSpan) && cell.colSpan >= 1 && Number.isInteger(cell.rowSpan) && cell.rowSpan >= 1 && runsValid(cell.runs)))
      || (table.widths !== undefined && (!Array.isArray(table.widths) || !table.widths.every((width) => Number.isFinite(width) && width > 0)))
      || !tableValid(table)) return unsupported;
    const row = ({ cells }: TableContent['rows'][number], index: number, Tag: 'td' | 'th') => <tr key={index}>{cells.map((cell, column) => cell.covered ? null :
      <Tag key={column} scope={Tag === 'th' ? 'col' : undefined} colSpan={cell.colSpan} rowSpan={cell.rowSpan}
        style={{ ...textStyle, border: '1px solid var(--color-border)', padding: 8 }}><Runs runs={cell.runs} navigate={navigate} /></Tag>)}</tr>;
    const widthSum = table.widths?.reduce((sum, width) => sum + width, 0) ?? 1;
    return <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
      {table.widths && <colgroup>{table.widths.map((width, index) => <col key={index} style={{ width: `${100 * width / widthSum}%` }} />)}</colgroup>}
      {table.headerRow && <thead>{row(table.rows[0]!, 0, 'th')}</thead>}
      <tbody>{table.rows.slice(table.headerRow ? 1 : 0).map((item, index) => row(item, index, 'td'))}</tbody>
    </table></div>;
  }
  if (depth >= MAX_CONTAINER_DEPTH) return unsupported;
  const render = (blocks: ReaderBlock[], key: string) => <LongreadContent {...props} blocks={blocks.slice(0, MAX_SLOT_BLOCKS).filter((item) => item && typeof item.type === 'string')} chapter={`${props.chapter}-${id}-${key}`} depth={depth + 1} wideChapter={false} chapterPadding={false} />;
  if (block.type === 'section') {
    const parsed = longreadSectionSchema.safeParse(content);
    return parsed.success ? <SectionBlock section={parsed.data} t={t} inReader={props.inReader === true}>{render(parsed.data.blocks, 'section')}</SectionBlock> : unsupported;
  }
  if (block.type === 'columns') {
    const { columns } = content as ColumnsContent;
    if (!Array.isArray(columns) || ![2, 3].includes(columns.length) || !columns.every((column) => Array.isArray(column?.blocks))) return unsupported;
    return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 10rem), 1fr))', gap: 12 }}>
      {columns.map((column, index) => <div style={{ minWidth: 0 }} key={index}>{render(column.blocks, String(index))}</div>)}
    </div>;
  }
  const { items } = content as ItemsContent;
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS || !items.every((item) => typeof item?.id === 'string' && typeof item.title === 'string' && Array.isArray(item.blocks))) return unsupported;
  if (new Set(items.map((item) => item.id)).size !== items.length) return unsupported;
  if (block.type === 'accordion') return <>{items.map((item, index) => <details key={index} open={item.open === true}>
    <summary style={{ minHeight: 44 }}>{item.title}</summary>{render(item.blocks, String(index))}
  </details>)}</>;
  const tab = items.find((item) => item.id === active) ?? items[0]!;
  return <>
    <Tabs label={t('longread.composite.tabList')} tabs={items.map((item) => ({ key: item.id, label: item.title }))} value={tab.id} onChange={setActive} idPrefix={id} />
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab.id}`}>{render(tab.blocks, tab.id)}</div>
  </>;
}

export function LongreadContent({ blocks, chapter, allowCopy, navigate, t, depth = 0, inReader = false, wideChapter = false, chapterPadding = false, measure = false, offline = false }: ContentProps) {
  return <>{blocks.map((block, index) => {
    if (block.hidden) return null;
    const key = block.id ?? index;
    const metricId = block.metricId ?? block.id;
    const attrs = measure && metricId ? { 'data-lr-metric-block': metricId, 'data-lr-metric-type': block.type } : {};
    if (block.type === 'section' && block.schemaVersion === 1) {
      const { effect, speed, delay } = block.settings ?? {};
      return <div key={key} {...attrs} style={chapterPadding ? { marginInline: -16 } : undefined}>
        <BlockAppearance settings={{ effect, speed, delay }}>{renderBlock(block, index)}</BlockAppearance>
      </div>;
    }
    const content = <BlockAppearance key={key} settings={block.settings}>{inReader && typeof block.id === 'string' && isMarkable(block.type) ? <MarkableBlock blockId={block.id}>{renderBlock(block, index)}</MarkableBlock> : renderBlock(block, index)}</BlockAppearance>;
    return wideChapter || (measure && metricId)
      ? <div key={key} {...attrs} style={wideChapter ? chapterColumn : undefined}>{content}</div>
      : content;
  })}</>;

  function renderBlock(block: ReaderBlock, index: number) {
    if (block.schemaVersion === 1 && compositeTypes.includes(block.type)) return <Composite key={block.id ?? index} {...{ block, chapter, allowCopy, navigate, t, depth, inReader, measure, offline }} />;
    if (block.type === 'continue' && block.schemaVersion === 1) return <div className="lr-no-print" key={block.id ?? index}><ContinueBlock blockId={block.id} content={block.content} /></div>;
    if (block.type === 'exercise' && block.schemaVersion === 1) return <div className="lr-no-print" key={block.id ?? index}>{offline ? <p role="note">{t('longreadOffline.exercise')}</p> : <ExerciseBlock block={block} />}</div>;
    if (block.schemaVersion === 1 && isVisualType(block.type)) return <VisualBlock key={block.id ?? index} type={block.type} blockId={block.id} content={block.content} />;
    const value = safeBlock(block);
    if (block.type === 'animation' || block.type === 'lottie') return <div key={index}><p className="lr-no-print" role="note">{t('longreadReader.unsupported')}</p><PrintMediaPlaceholder kind="animation" /></div>;
    if (!value) return <p key={index} role="note">{t('longreadReader.unsupported')}</p>;
    if (value.type === 'video' || value.type === 'embed') return <div key={index}>
      <div className="lr-no-print">{value.type === 'video' ? <MediaPlayer type="video" content={value.content} /> : offline ? <p role="note">{t('longreadOffline.onlineMedia')}</p> : <EmbeddedVideo content={value.content} />}</div>
      <PrintMediaPlaceholder kind="video" caption={value.content.caption} />
    </div>;
    if (value.type === 'audio') return <div key={index} className="lr-no-print"><MediaPlayer type="audio" content={value.content} /></div>;
    if (value.type === 'image') return <MediaImage key={index} image={block.settings?.align ? { ...value.content, align: block.settings.align } : value.content} />;
    if (value.type === 'attachments') return <div className="lr-no-print" key={index}>{value.content.files.map((file) => <MediaAttachment key={file.fileId} {...file} />)}</div>;
    if (value.type === 'divider') return <hr key={index} className={dividerClass(value.content.style)} />;
    if (value.type === 'code') return <Code key={index} {...value.content} allowCopy={allowCopy} t={t} />;
    if (value.type === 'list') return <div key={index} style={{ ...textStyle, ...alignStyle(block.settings?.align ?? value.content.align) }}><List content={value.content} navigate={navigate} /></div>;
    const body = <Runs runs={value.content.runs} navigate={navigate} />;
    if (value.type === 'heading') {
      const level = value.content.level ?? 2;
      const headingLevel = inReader ? Math.max(3, level + 1) : level;
      const Heading = `h${headingLevel}` as 'h1' | 'h2' | 'h3' | 'h4';
      return <Heading key={index} id={headingId(chapter, index)} data-reader-heading={index} tabIndex={-1} style={{ overflowWrap: 'anywhere', scrollMarginTop: 100, ...alignStyle(block.settings?.align ?? value.content.align) }}>{body}</Heading>;
    }
    if (value.type === 'quote') return <blockquote key={index} style={{ ...textStyle, ...alignStyle(block.settings?.align ?? value.content.align), marginInline: 0, paddingInlineStart: 20, borderInlineStart: '3px solid var(--color-primary)' }}>{body}<QuoteAuthor content={value.content} /></blockquote>;
    if (value.type === 'note') return <aside key={index} role="note" style={{ ...textStyle, ...alignStyle(block.settings?.align ?? value.content.align), padding: 16, border: '1px solid var(--color-border)', borderRadius: 12 }}>{body}</aside>;
    return <p key={index} style={{ ...textStyle, ...alignStyle(block.settings?.align ?? value.content.align) }}>{body}</p>;
  }
}
