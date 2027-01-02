import { isImageContent as safeImage, isAttachmentsContent } from '../longread-files/model.js';
import { audioContentSchema, videoContentSchema, embedContentSchema, type LongreadAudio, type LongreadVideo, type LongreadEmbed } from '@lms/shared/longread-media';
import type { LongreadImage, ReaderBlock, ReaderChapter } from '../../shared/api/longreads.js';
import { dividerContent, extrasValid } from './variants.js';
import { runStyleValid, safeHref, type Run } from '../longread-editor/model.js';

export type TextContent = { align?: 'center' | 'right' | 'justify'; runs: Run[]; level?: 1 | 2 | 3; excludeFromToc?: boolean; caption?: string; tone?: string; photo?: { fileId: string } | null };
export type ListContent = { align?: 'center' | 'right' | 'justify'; ordered: boolean; marker?: 'check' | 'arrow' | 'star'; items: { level: number; runs: Run[] }[] };
export type CodeContent = { code: string; language: string };
export { safeImage };
export type SafeBlock = { type: 'audio'; content: LongreadAudio } | { type: 'video'; content: LongreadVideo } | { type: 'embed'; content: LongreadEmbed } | { type: 'image'; content: LongreadImage } | { type: 'attachments'; content: { files: { fileId: string; label?: string }[] } } | { type: 'paragraph' | 'heading' | 'quote' | 'note'; content: TextContent } | { type: 'list'; content: ListContent } | { type: 'code'; content: CodeContent } | { type: 'divider'; content: { style?: 'dots' | 'wave' | 'slant' } };
export function runsValid(raw: unknown): raw is Run[] {
  return Array.isArray(raw) && raw.length <= 500 && raw.every((run) => run && typeof run === 'object' && typeof run.text === 'string' && run.text.length <= 20_000
    && ['bold', 'italic', 'underline', 'code'].every((mark) => run[mark] === undefined || typeof run[mark] === 'boolean')
    && (run.href === undefined || (typeof run.href === 'string' && safeHref(run.href))) && runStyleValid(run));
}
type Content = Record<string, unknown>;
const parsedBlock = <T extends 'audio' | 'video' | 'embed', C>(type: T, parsed: { success: boolean; data?: C }) => (parsed.success ? { type, content: parsed.data as C } : null);

/** Blocks that are not made of text, by type. */
const MEDIA = new Map<string, (content: Content) => SafeBlock | null>([
  ['audio', (content) => parsedBlock('audio', audioContentSchema.safeParse(content))],
  ['video', (content) => parsedBlock('video', videoContentSchema.safeParse(content))],
  ['embed', (content) => parsedBlock('embed', embedContentSchema.safeParse(content))],
  ['image', (content) => (safeImage(content) ? { type: 'image', content } : null)],
  ['attachments', (content) => (isAttachmentsContent(content) ? { type: 'attachments', content } : null)],
  ['divider', (content) => ({ type: 'divider', content: dividerContent(content) })],
  ['code', (content) => (typeof content.code === 'string' && content.code.length <= 50_000 && typeof content.language === 'string' ? { type: 'code', content: content as CodeContent } : null)],
]);

function safeList(content: Content): SafeBlock | null {
  if (!Array.isArray(content.items) || content.items.length > 500) return null;
  let previous = 0;
  if (!content.items.every((item) => {
    const level: unknown = item?.level;
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 3 || level > previous + 1 || !runsValid(item.runs)) return false;
    previous = level; return true;
  })) return null;
  return { type: 'list', content: content as ListContent };
}

const optional = (value: unknown, valid: (value: unknown) => boolean) => value === undefined || valid(value);

function safeText(type: string, content: Content): SafeBlock | null {
  if (!['paragraph', 'heading', 'quote', 'note'].includes(type) || !runsValid(content.runs)) return null;
  if (type === 'heading' && ![1, 2, 3].includes(content.level as number)) return null;
  if (!optional(content.caption, (caption) => typeof caption === 'string')) return null;
  if (!optional(content.tone, (tone) => ['info', 'success', 'warning', 'danger'].includes(tone as string))) return null;
  return { type: type as 'paragraph' | 'heading' | 'quote' | 'note', content: content as TextContent };
}

/** Rendering never interprets HTML, uses editor HTML or loads an editor engine. */
export function safeBlock(block: ReaderBlock): SafeBlock | null {
  if (block.hidden || block.schemaVersion !== 1 || !block.content || typeof block.content !== 'object' || Array.isArray(block.content)) return null;
  const content = block.content as Content;
  const media = MEDIA.get(block.type);
  if (media) return media(content);
  if (!extrasValid(block.type, content)) return null;
  return block.type === 'list' ? safeList(content) : safeText(block.type, content);
}
export const headingId = (chapter: string, index: number) => `longread-${chapter}-heading-${index}`;
export const chapterHash = (chapter: string, headingIndex?: number | null) => `#${new URLSearchParams({ chapter, ...(headingIndex != null ? { heading: String(headingIndex) } : {}) })}`;
export function readHash(hash: string): { chapter?: string; headingIndex?: number } {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const chapter = params.get('chapter') ?? undefined;
  const heading = params.get('heading');
  return { chapter, ...(heading !== null && /^\d{1,3}$/.test(heading) ? { headingIndex: Number(heading) } : {}) };
}
export type TocEntry = { index: number; label: string; level: 2 | 3; children: TocEntry[] };
export function chapterContents(chapter: ReaderChapter): TocEntry[] {
  const entries: TocEntry[] = []; let parent: TocEntry | null = null;
  chapter.blocks.forEach((block, index) => {
    const value = safeBlock(block);
    if (!value || value.type !== 'heading' || ![2, 3].includes(value.content.level!)) return;
    if (value.content.level === 2) parent = null;
    if (value.content.excludeFromToc) return;
    const entry: TocEntry = { index, label: value.content.runs.map((run) => run.text).join(''), level: value.content.level as 2 | 3, children: [] };
    if (entry.level === 3 && parent) parent.children.push(entry); else entries.push(entry);
    if (entry.level === 2) parent = entry;
  });
  return entries;
}
