import { isImageContent, isAttachmentsContent } from '../longread-files/model.js';
import { blockAlign, DESCRIPTION_SIZES } from '@lms/shared/checklist-description';
import { chapterBackgroundSchema, longreadBlockSettingsSchema, longreadSectionSchema, longreadThemeSchema, type LongreadBlockSettings } from '@lms/shared/longread-theme';
import { continueContentSchema } from '@lms/shared/longread-progress';
import { exerciseContentSchema } from '@lms/shared/longread-exercises';
import { audioContentSchema, videoContentSchema, embedContentSchema } from '@lms/shared/longread-media';
import type { LongreadDraft, SaveLongread } from '../../shared/api/longreads.js';
import { isVisualType, newVisualContent, visualContentValid, VISUAL_BLOCK_TYPES, type VisualBlockType } from '../longread-visual/model.js';
import { containerDepth, countNested, emptyTable, MAX_CONTAINER_DEPTH, MAX_ITEMS, MAX_NESTED_BLOCKS, MAX_SLOT_BLOCKS, slotsOf, tableValid, type NestedBlock, type TableContent } from './composite.js';

export type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; code?: boolean; href?: string; color?: string; size?: number; uppercase?: boolean };
/** Colour, size and capitals of a run: only the values the formatting window can produce are valid. */
export const runStyleValid = (run: Run) => (run.color === undefined || typeof run.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(run.color))
  && (run.size === undefined || (DESCRIPTION_SIZES as readonly number[]).includes(run.size as number)) && (run.uppercase === undefined || typeof run.uppercase === 'boolean');
export type TextBlockType = 'paragraph' | 'heading' | 'list' | 'quote' | 'note' | 'divider' | 'code';
export type CompositeBlockType = 'table' | 'columns' | 'tabs' | 'accordion' | 'section';
export type AddableBlockType = TextBlockType | CompositeBlockType | VisualBlockType | 'image' | 'attachments' | 'audio' | 'video' | 'embed' | 'exercise' | 'continue';
export const textBlockTypes: TextBlockType[] = ['paragraph', 'heading', 'list', 'quote', 'note', 'divider', 'code'];
export const compositeTypes: string[] = ['table', 'columns', 'tabs', 'accordion', 'section'];
export const blockTypes: AddableBlockType[] = [...textBlockTypes, 'image', 'attachments', 'audio', 'video', 'embed', 'exercise', 'continue', 'table', 'columns', 'tabs', 'accordion', 'section', ...VISUAL_BLOCK_TYPES];
export type EditorBlock = { key: string; type: string; schemaVersion: number; title: string | null; hidden: boolean; settings?: LongreadBlockSettings; content: Record<string, unknown> };
export type EditorChapter = { cover?: LongreadDraft['settings']['cover']; background?: string | null; key: string; title: string; hidden: boolean; blocks: EditorBlock[] };
export type EditorDocument = { chapters: EditorChapter[]; settings?: LongreadDraft['settings'] };
export const safeHref = (value: string) => /^(?:https?:\/\/[^\s]+|mailto:[^\s]+|#[A-Za-z0-9_-]+)$/i.test(value) && value.length <= 2048;
export const editableBlock = (block: EditorBlock) => block.schemaVersion === 1 && blockTypes.includes(block.type as AddableBlockType);
export function fromDraft(draft: LongreadDraft): EditorDocument {
  return { settings: structuredClone(draft.settings), chapters: draft.chapters.map((chapter) => ({ key: chapter.id, title: chapter.title, hidden: chapter.hidden, ...(chapter.cover ? { cover: structuredClone(chapter.cover) } : {}), ...(chapter.background ? { background: chapter.background } : {}),
    blocks: chapter.blocks.map((block) => ({ key: block.id, type: block.type, schemaVersion: block.schemaVersion, title: block.title ?? null, hidden: block.hidden ?? false, ...(block.settings ? { settings: structuredClone(block.settings) } : {}), content: structuredClone(block.content) })) })) };
}
export function initialIds(draft: LongreadDraft): Map<string, string> {
  return new Map(draft.chapters.flatMap((chapter) => [[chapter.id, chapter.id], ...chapter.blocks.map((block) => [block.id, block.id])]) as [string, string][]);
}
export function savedIds(sent: EditorDocument, saved: LongreadDraft): Map<string, string> {
  const ids = new Map<string, string>();
  sent.chapters.forEach((chapter, index) => {
    const stored = saved.chapters[index];
    if (!stored) throw new Error('Invalid saved chapter');
    ids.set(chapter.key, stored.id);
    chapter.blocks.forEach((block, position) => {
      const savedBlock = stored.blocks[position];
      if (!savedBlock) throw new Error('Invalid saved block');
      ids.set(block.key, savedBlock.id);
    });
  });
  return ids;
}
export function toSave(document: EditorDocument, revision: number, settings: LongreadDraft['settings'], ids: Map<string, string>): SaveLongread {
  return { revision, settings: document.settings ?? settings, chapters: document.chapters.map((chapter) => ({
    ...(ids.has(chapter.key) ? { id: ids.get(chapter.key) } : {}), title: chapter.title, hidden: chapter.hidden, ...(chapter.cover !== undefined ? { cover: chapter.cover } : {}), ...(chapter.background !== undefined ? { background: chapter.background } : {}),
    blocks: chapter.blocks.map(({ key, ...block }) => ({ ...(ids.has(key) ? { id: ids.get(key) } : {}), ...block })),
  })) };
}
export function newBlock(type: AddableBlockType, itemTitle: (number: number) => string = String, visualText?: (key: string, number: number) => string): EditorBlock {
  if (isVisualType(type)) return { key: crypto.randomUUID(), type, schemaVersion: 1, title: null, hidden: false, content: newVisualContent(type, visualText) };
  const content: Record<Exclude<AddableBlockType, VisualBlockType>, Record<string, unknown>> = {
    exercise: exerciseContentSchema.parse({}),
    continue: continueContentSchema.parse({}),
    paragraph: { runs: [] }, heading: { level: 2, runs: [] }, quote: { runs: [], caption: '' },
    note: { runs: [], tone: 'info' }, divider: {}, code: { language: 'javascript', code: '' }, list: { ordered: false, items: [{ level: 1, runs: [] }] },
    image: { fileId: null, alt: '', caption: '', width: 100, align: 'center' }, attachments: { files: [] },
    audio: { fileId: null, caption: '' }, video: { source: 'file', fileId: null, poster: null, caption: '', width: 100 }, embed: { source: null, caption: '', width: 100 },
    section: longreadSectionSchema.parse({}),
    table: emptyTable() as unknown as Record<string, unknown>,
    columns: { count: 2, columns: [{ id: crypto.randomUUID(), blocks: [] }, { id: crypto.randomUUID(), blocks: [] }] },
    tabs: { items: [1, 2].map((n) => ({ id: crypto.randomUUID(), title: itemTitle(n), blocks: [] })) },
    accordion: { items: [1, 2].map((n) => ({ id: crypto.randomUUID(), title: itemTitle(n), open: false, blocks: [] })) },
  };
  return { key: crypto.randomUUID(), type, schemaVersion: 1, title: null, hidden: false, content: content[type as Exclude<AddableBlockType, VisualBlockType>] };
}
export function copyContent(value: unknown, ids = new Map<string, string>()): unknown {
  if (Array.isArray(value)) return value.map((item) => copyContent(item, ids));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (key === 'id' && typeof item === 'string' && /^[0-9a-f-]{36}$/i.test(item)) {
      if (!ids.has(item)) ids.set(item, crypto.randomUUID());
      return [key, ids.get(item)];
    }
    return [key, copyContent(item, ids)];
  }));
}
export function copyBlock(block: EditorBlock): EditorBlock {
  return { ...block, key: crypto.randomUUID(), content: copyContent(block.content) as Record<string, unknown> };
}
export function moveItem<T>(items: T[], index: number, delta: number): T[] {
  if (index + delta < 0 || index + delta >= items.length) return items;
  const next = [...items]; const [item] = next.splice(index, 1); next.splice(index + delta, 0, item!); return next;
}
export function documentValid(document: EditorDocument): boolean {
  const count = document.settings?.requiredChapters;
  if (count !== undefined && (!Number.isInteger(count) || count < 0 || count > 200)) return false;
  if ([document.settings?.cover, ...document.chapters.map((chapter) => chapter.cover)].some((cover) => cover && !contentValid({ key: 'cover', type: 'image', schemaVersion: 1, title: null, hidden: false, content: cover as unknown as Record<string, unknown> }))) return false;
  if (document.settings?.theme && !longreadThemeSchema.safeParse(document.settings.theme).success) return false;
  if (document.chapters.some((chapter) => chapter.background && !chapterBackgroundSchema.safeParse(chapter.background).success)) return false;
  return document.chapters.length > 0 && document.chapters.length <= 200 && document.chapters.every((chapter) =>
    chapter.title.trim().length > 0 && chapter.title.length <= 200 && chapter.blocks.length <= 1000 && chapter.blocks.every((block) =>
      (block.title?.length ?? 0) <= 200 && new TextEncoder().encode(JSON.stringify(block.content)).length <= 100_000 && (block.settings === undefined || longreadBlockSettingsSchema.safeParse(block.settings).success) && contentValid(block)))
    && document.chapters.reduce((count, chapter) => count + chapter.blocks.length, 0) <= 5000;
}
const runsValid = (runs: unknown) => Array.isArray(runs) && runs.length <= 500 && runs.every((run: Run) => typeof run.text === 'string' && run.text.length <= 20_000 && (!run.href || safeHref(run.href)) && runStyleValid(run));

/** Blocks whose content is checked as a whole, by type. */
const CONTENT_CHECKS = new Map<string, (content: Record<string, unknown>) => boolean>([
  ['continue', (content) => continueContentSchema.safeParse(content).success],
  ['exercise', (content) => exerciseContentSchema.safeParse(content).success],
  ['image', (content) => isImageContent(content)],
  ['attachments', (content) => isAttachmentsContent(content)],
  ['audio', (content) => audioContentSchema.safeParse(content).success],
  ['video', (content) => videoContentSchema.safeParse(content).success],
  ['embed', (content) => embedContentSchema.safeParse(content).success],
  ['code', (content) => typeof content.code === 'string' && content.code.length <= 50_000],
  ['divider', () => true],
]);

function listValid(items: unknown): boolean {
  if (!Array.isArray(items) || items.length > 500) return false;
  let previous = 0;
  return items.every((item: { level: number; runs: Run[] }) => {
    const valid = Number.isInteger(item.level) && item.level >= 1 && item.level <= 3 && item.level <= previous + 1 && runsValid(item.runs);
    previous = item.level; return valid;
  });
}

function contentValid(block: EditorBlock): boolean {
  if (!editableBlock(block)) return true;
  if (compositeTypes.includes(block.type)) return compositeValid(block);
  const check = CONTENT_CHECKS.get(block.type);
  if (check) return check(block.content);
  if (isVisualType(block.type)) return visualContentValid(block.type, block.content);
  if (block.content.align !== undefined && !blockAlign(block.content.align)) return false;
  return block.type === 'list' ? listValid(block.content.items) : runsValid(block.content.runs);
}

/** Mirrors the server rules for composite blocks so the editor does not keep trying to save what would be rejected. */
function compositeValid(block: EditorBlock): boolean {
  if (block.type === 'table') {
    const table = block.content as unknown as TableContent;
    return tableValid(table) && table.rows.every((row) => row.cells.every((cell) => cell.runs.every((run) => typeof run.text === 'string' && run.text.length <= 20_000)));
  }
  const content = block.content as { count?: number; columns?: { id: string; blocks: NestedBlock[] }[]; items?: { id: string; title: string; blocks: NestedBlock[] }[] };
  const slots = slotsOf(block as unknown as NestedBlock);
  if (block.type === 'section') {
    if (!longreadSectionSchema.safeParse(content).success) return false;
  } else if (block.type === 'columns' ? content.columns?.length !== content.count || ![2, 3].includes(content.count ?? 0) : !content.items?.length || content.items.length > MAX_ITEMS
    || content.items.some((item) => !item.title.trim() || item.title.length > 100)) return false;
  const ids = new Set<string>();
  const unique = (value: string) => !ids.has(value) && !!ids.add(value);
  const nestedValid = (nested: NestedBlock, depth: number): boolean => {
    if (!unique(nested.id)) return false;
    if (compositeTypes.includes(nested.type)) {
      if (depth + 1 > MAX_CONTAINER_DEPTH && nested.type !== 'table') return false;
      return compositeValid({ key: nested.id, type: nested.type, schemaVersion: 1, title: null, hidden: false, content: nested.content }) && (nested.type === 'table' || containerDepth(nested) + depth <= MAX_CONTAINER_DEPTH);
    }
    return contentValid({ key: nested.id, type: nested.type, schemaVersion: 1, title: null, hidden: false, content: nested.content });
  };
  return slots.every((slot) => slot.length <= MAX_SLOT_BLOCKS && slot.every((nested) => nestedValid(nested, 1))) && countNested(slots.flat()) <= MAX_NESTED_BLOCKS
    && [...(content.columns ?? []), ...(content.items ?? [])].every((entry) => unique(entry.id));
}

/** The blocks with a copy put right after the one it was made from. */
export function insertAfter(blocks: EditorBlock[], key: string, block: EditorBlock): EditorBlock[] {
  const position = blocks.findIndex((item) => item.key === key) + 1;
  return [...blocks.slice(0, position), block, ...blocks.slice(position)];
}
