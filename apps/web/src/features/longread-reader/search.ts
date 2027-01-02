import { plainText } from '../../shared/RichText.js';
import type { ReaderBlock, ReaderChapter } from '../../shared/api/longreads.js';

/** A block that can carry a mark, with its readable text. Containers (sections, columns, tabs, accordion) only hold other blocks. */
export type TextBlock = { blockId: string; chapter: string; chapterTitle: string; type: string; text: string };

const CONTAINERS = new Set(['section', 'columns', 'tabs', 'accordion']);
const NOT_MARKABLE = new Set(['continue', 'exercise', 'divider', 'reaction']);
const SKIP_KEYS = new Set(['id', 'fileId', 'characterId', 'align', 'color', 'textColor', 'kind', 'type', 'mode', 'position', 'icon', 'orientation', 'size', 'tone', 'shape', 'effect', 'speed', 'language', 'height', 'width', 'shade', 'url', 'href', 'imageUrl', 'level', 'perRow', 'count']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isReadable = (text: string) => text.length >= 1 && !UUID.test(text) && !/^#[0-9a-f]{6}$/i.test(text) && !/^https?:\/\//i.test(text);
const isRuns = (value: unknown) => Array.isArray(value) && value.every((run) => typeof (run as { text?: unknown })?.text === 'string');

function objectStrings(object: Record<string, unknown>, out: string[], depth: number) {
  // Text runs are joined without a break, so a word split by bold type is still one word.
  const joined = isRuns(object.runs);
  if (joined) out.push((object.runs as { text: string }[]).map((run) => run.text).join(''));
  for (const [key, item] of Object.entries(object)) if (!(joined && key === 'runs') && !SKIP_KEYS.has(key)) strings(item, out, depth + 1);
}

/** Every string a person can read in a block's content: text runs, items, captions, cells. Settings, ids, colours and addresses are left out. */
function strings(value: unknown, out: string[], depth = 0): void {
  if (depth > 8 || out.length > 400) return;
  if (typeof value === 'string') {
    const text = plainText(value).trim();
    if (isReadable(text)) out.push(text);
  } else if (Array.isArray(value)) for (const item of value) strings(item, out, depth + 1);
  else if (value && typeof value === 'object') objectStrings(value as Record<string, unknown>, out, depth);
}
export function blockText(block: Pick<ReaderBlock, 'type' | 'content'>): string {
  if (!block.content || typeof block.content !== 'object') return '';
  const out: string[] = [];
  if (block.type === 'code') { const code = (block.content as { code?: unknown }).code; return typeof code === 'string' ? code.slice(0, 2000) : ''; }
  strings(block.content, out);
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

type Nested = { id?: string; type: string; hidden?: boolean; content: unknown; schemaVersion?: number };
type ContainerContent = { blocks?: Nested[]; columns?: { blocks?: Nested[] }[]; items?: { blocks?: Nested[] }[] };

/** The lists of blocks inside a container. */
function childLists(type: string, content: ContainerContent): Nested[][] {
  if (type === 'section') return [content.blocks ?? []];
  const parts = type === 'columns' ? content.columns : content.items;
  return (parts ?? []).map((part) => part?.blocks ?? []);
}

/** The blocks of a chapter that can be marked and searched, containers opened, in reading order. Hidden blocks are skipped. */
export function textBlocks(chapter: Pick<ReaderChapter, 'anchor' | 'title' | 'blocks'>): TextBlock[] {
  const out: TextBlock[] = [];
  const walk = (blocks: Nested[], depth: number) => {
    for (const block of blocks) {
      if (!block || block.hidden || typeof block.type !== 'string') continue;
      if (CONTAINERS.has(block.type)) {
        if (depth >= 4) continue;
        for (const list of childLists(block.type, (block.content ?? {}) as ContainerContent)) walk(list, depth + 1);
      } else if (typeof block.id === 'string' && !NOT_MARKABLE.has(block.type)) {
        out.push({ blockId: block.id, chapter: chapter.anchor, chapterTitle: chapter.title, type: block.type, text: blockText(block as ReaderBlock) });
      }
    }
  };
  walk(chapter.blocks as unknown as Nested[], 0);
  return out;
}
export const documentBlocks = (chapters: Pick<ReaderChapter, 'anchor' | 'title' | 'blocks'>[]): TextBlock[] => chapters.flatMap(textBlocks);

const fold = (value: string) => value.normalize('NFKC').toLowerCase().replace(/ё/g, 'е');
export const MIN_QUERY = 2;
export const MAX_HITS = 50;
export type SearchHit = TextBlock & { before: string; match: string; after: string };
/**
 * Searches the chapters the person has been given. A chapter that is still closed arrives with no blocks and a block after a closed «Continue» is not
 * sent either, so their text cannot be found here: the search only ever looks at what the reader already received.
 */
export function searchLongread(chapters: Pick<ReaderChapter, 'anchor' | 'title' | 'blocks'>[], query: string): SearchHit[] {
  const needle = fold(query.trim());
  if (needle.length < MIN_QUERY) return [];
  const hits: SearchHit[] = [];
  for (const block of documentBlocks(chapters)) {
    const at = fold(block.text).indexOf(needle);
    if (at < 0) continue;
    const from = Math.max(0, at - 40), to = Math.min(block.text.length, at + needle.length + 60);
    hits.push({ ...block, before: `${from > 0 ? '…' : ''}${block.text.slice(from, at)}`, match: block.text.slice(at, at + needle.length), after: `${block.text.slice(at + needle.length, to)}${to < block.text.length ? '…' : ''}` });
    if (hits.length >= MAX_HITS) break;
  }
  return hits;
}
/** A short quote of a block for lists. */
export const excerpt = (text: string, length = 90) => (text.length > length ? `${text.slice(0, length).trimEnd()}…` : text);
