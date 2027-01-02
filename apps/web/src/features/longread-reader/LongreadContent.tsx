import { BlockAppearance } from '../longread-theme/BlockAppearance.js';
import type { CSSProperties } from 'react';
import type { ReaderBlock } from '../../shared/api/longreads.js';
import type { ContentProps } from './CompositeBlock.js';
import { isMarkable, MarkableBlock } from './ReaderTools.js';
import { renderBlock, type BlockContext } from './renderBlock.js';

export const chapterColumn: CSSProperties = { maxInlineSize: 'var(--lr-reading-width, 68ch)', marginInline: 'auto' };

type Frame = { wideChapter: boolean; chapterPadding: boolean };

/** A section runs to the edges of the chapter, so only its effect is applied around it. */
function drawSection(block: ReaderBlock, index: number, context: BlockContext, { attrs, chapterPadding }: { attrs: Record<string, unknown>; chapterPadding: boolean }) {
  const { effect, speed, delay } = block.settings ?? {};
  return <div key={block.id ?? index} {...attrs} style={chapterPadding ? { marginInline: -16 } : undefined}>
    <BlockAppearance settings={{ effect, speed, delay }}>{renderBlock(block, index, context)}</BlockAppearance>
  </div>;
}

/** One block with its appearance effect, its measuring attributes and the reader's marks. */
function drawBlock(block: ReaderBlock, index: number, context: BlockContext, { wideChapter, chapterPadding }: Frame) {
  if (block.hidden) return null;
  const { measure, inReader } = context;
  const key = block.id ?? index;
  const metricId = block.metricId ?? block.id;
  const measured = Boolean(measure && metricId);
  const attrs = measured ? { 'data-lr-metric-block': metricId, 'data-lr-metric-type': block.type } : {};
  if (block.type === 'section' && block.schemaVersion === 1) return drawSection(block, index, context, { attrs, chapterPadding });
  const content = <BlockAppearance key={key} settings={block.settings}>{inReader && typeof block.id === 'string' && isMarkable(block.type) ? <MarkableBlock blockId={block.id}>{renderBlock(block, index, context)}</MarkableBlock> : renderBlock(block, index, context)}</BlockAppearance>;
  return wideChapter || measured
    ? <div key={key} {...attrs} style={wideChapter ? chapterColumn : undefined}>{content}</div>
    : content;
}

export function LongreadContent({ blocks, chapter, allowCopy, navigate, t, depth = 0, inReader = false, wideChapter = false, chapterPadding = false, measure = false, offline = false }: ContentProps) {
  const context: BlockContext = { chapter, allowCopy, navigate, t, depth, inReader, measure, offline, Content: LongreadContent };
  return <>{blocks.map((block, index) => drawBlock(block, index, context, { wideChapter, chapterPadding }))}</>;
}
