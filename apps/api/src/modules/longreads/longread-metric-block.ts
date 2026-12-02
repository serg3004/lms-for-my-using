import { createHash } from 'node:crypto';

import { childGroups, type SnapshotBlock } from './longread-publish-check.js';

export type MetricBlock = Omit<SnapshotBlock, 'question'>;

/** Existing published versions may have no block id. Derive one from their immutable structure. */
export function metricBlockId(chapter: string, index: number, block: MetricBlock) {
  const id = block.metricId ?? block.id ?? block.translationId;
  if (id) return id;
  const hex = createHash('sha256').update(JSON.stringify([chapter, index, block.type])).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function visibleMetricBlocks(chapter: { anchor: string; blocks: MetricBlock[] }) {
  const nested = (blocks: MetricBlock[]): MetricBlock[] =>
    blocks.filter((block) => !block.hidden).flatMap((block) => [block, ...nested(childGroups(block).flat())]);
  return nested(chapter.blocks.map((block, index) => ({ ...block, metricId: metricBlockId(chapter.anchor, index, block) })));
}
