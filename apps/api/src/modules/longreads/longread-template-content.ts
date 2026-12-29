import { z } from 'zod';
import { longreadThemeSchema, themeFontFileIds } from '@lms/shared/longread-theme';

import { collectFileIds } from '../upload/public.js';
import { LONGREAD_SCHEMA_VERSION, validateBlockContent } from './longread-blocks.js';
import { longreadSettingsSchema, MAX_BLOCKS_PER_DOCUMENT, MAX_CHAPTERS, saveBlockSchema, saveChapterSchema } from './longreads.schemas.js';

/**
 * PR 598: what a longread template keeps. The structure (chapters, blocks), the reading settings and the look; nothing that belongs to
 * people or to files: no results, no progress, no tests, no uploaded files, no language versions. A block that would need a file or a
 * test becomes a note that says what was there, so the author sees where to put their own.
 */
export const templateBlockSchema = saveBlockSchema.omit({ id: true });
export const templateChapterSchema = saveChapterSchema.omit({ id: true, cover: true }).extend({ blocks: z.array(templateBlockSchema).max(1000) });
export const templateSettingsSchema = longreadSettingsSchema;
export const templateContentSchema = z.object({
  settings: templateSettingsSchema,
  chapters: z.array(templateChapterSchema).min(1).max(MAX_CHAPTERS),
}).strict();
export type TemplateContent = z.infer<typeof templateContentSchema>;
export type TemplateChapter = z.infer<typeof templateChapterSchema>;

export const TEMPLATE_LANGUAGES = ['ru', 'en', 'kk', 'zh'] as const;
export type TemplateLanguage = (typeof TEMPLATE_LANGUAGES)[number];

/** The note that takes the place of a block that cannot travel in a template. */
const placeholderText: Record<TemplateLanguage, (what: string) => string> = {
  ru: (what) => `Здесь был блок «${what}». Добавьте свой файл или упражнение.`,
  en: (what) => `A “${what}” block was here. Add your own file or exercise.`,
  kk: (what) => `Мұнда «${what}» блогы болды. Өз файлыңызды немесе жаттығуыңызды қосыңыз.`,
  zh: (what) => `这里原有“${what}”模块。请添加您自己的文件或练习。`,
};

type SourceBlock = { type: string; schemaVersion: number; title: string | null; hidden: boolean; content: unknown; settings?: unknown };
export type SourceChapter = { title: string; hidden: boolean; background: string | null; blocks: SourceBlock[] };

/** True when the value holds an uploaded file (any `fileId`) or an exercise block, however deeply it is nested. */
function needsOutsideData(value: unknown): boolean {
  if (collectFileIds(value).size) return true;
  const pending: unknown[] = [value];
  while (pending.length) {
    const item = pending.pop();
    if (Array.isArray(item)) pending.push(...item);
    else if (item && typeof item === 'object') {
      if ((item as { type?: unknown }).type === 'exercise') return true;
      pending.push(...Object.values(item));
    }
  }
  return false;
}

function plainLabel(block: SourceBlock) {
  return (block.title?.trim() || block.type).slice(0, 80);
}

export function sanitizeSettings(source: unknown): TemplateContent['settings'] {
  const parsed = longreadSettingsSchema.parse(source ?? {});
  const rest: Record<string, unknown> = { ...parsed };
  for (const key of ['translations', 'languageVersions', 'cover', 'grading']) delete rest[key];
  // A custom font is a file of one longread; the template keeps only ready-made fonts.
  const theme = rest.theme && !themeFontFileIds(longreadThemeSchema.parse(rest.theme)).length ? rest.theme : undefined;
  delete rest.theme;
  return longreadSettingsSchema.parse({ ...rest, ...(theme ? { theme } : {}) });
}

/** Only the four known languages pick a text; anything else falls back to Russian instead of calling an unexpected property. */
function placeholderFor(language: string, label: string) {
  const make = (TEMPLATE_LANGUAGES as readonly string[]).includes(language) ? placeholderText[language as TemplateLanguage] : placeholderText.ru;
  return make(label);
}

/** Turns the chapters of a draft into template chapters. Everything is checked again with the block rules, so a template is always valid. */
export function sanitizeChapters(source: SourceChapter[], language: TemplateLanguage): TemplateChapter[] {
  let count = 0;
  const chapters = source.map((chapter) => ({
    title: chapter.title,
    hidden: chapter.hidden,
    ...(chapter.background ? { background: chapter.background } : {}),
    blocks: chapter.blocks.map((source) => {
      count += 1;
      // The photo of a quote's author is a file of one longread: the words stay, the photo does not.
      const block = source.type === 'quote' ? { ...source, content: { ...(source.content as object), photo: undefined } } : source;
      if (block.type === 'exercise' || needsOutsideData(block.content)) {
        const content = { runs: [{ text: placeholderFor(language, plainLabel(block)) }], tone: 'info' };
        return { type: 'note', schemaVersion: LONGREAD_SCHEMA_VERSION, title: null, hidden: block.hidden, content };
      }
      const content = block.type === 'continue' && (block.content as { mode?: string } | null)?.mode !== 'free'
        ? { ...(block.content as object), mode: 'free' } : block.content;
      return {
        type: block.type, schemaVersion: block.schemaVersion, title: block.title, hidden: block.hidden, content,
        ...(block.settings ? { settings: block.settings } : {}),
      };
    }),
  }));
  if (count > MAX_BLOCKS_PER_DOCUMENT) throw new Error('Too many blocks');
  return chapters.map((chapter) => templateChapterSchema.parse({
    ...chapter,
    blocks: chapter.blocks.map((block) => {
      const result = validateBlockContent(block.type, block.content, undefined);
      if (!result.ok) throw new Error(result.message);
      return { ...block, content: result.content };
    }),
  }));
}

/** Reads a stored template back; anything that no longer passes the rules is refused instead of reaching a new longread. */
export function readTemplateContent(stored: unknown): TemplateContent {
  const content = templateContentSchema.parse(stored);
  for (const chapter of content.chapters) {
    for (const block of chapter.blocks) {
      const result = validateBlockContent(block.type, block.content, undefined);
      if (!result.ok || block.type === 'exercise' || needsOutsideData(result.content)) throw new Error('Invalid template');
      block.content = result.content;
    }
  }
  if (needsOutsideData(content.settings)) throw new Error('Invalid template');
  return content;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A dialogue line names its speaker, a point of a 360° photo the scene it leads to and a scenario answer its next step. */
const ID_KEYS = new Set(['id', 'blockId', 'characterId', 'target', 'next']);
/** Every `id` inside block content (nested blocks, tabs, columns) is replaced, so two longreads made from one template share no id; what points at an id follows it. */
export function withFreshIds<T>(value: T, make: () => string): T {
  const map = new Map<string, string>();
  const walk = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(walk);
    if (!item || typeof item !== 'object') return item;
    return Object.fromEntries(Object.entries(item).map(([key, child]) => {
      if (ID_KEYS.has(key) && typeof child === 'string' && UUID.test(child)) {
        if (!map.has(child)) map.set(child, make());
        return [key, map.get(child)];
      }
      return [key, walk(child)];
    }));
  };
  return walk(value) as T;
}

/** The title list and a first line of text, so the catalog can show what is inside without opening the template. */
export function templateOutline(content: TemplateContent) {
  const preview = content.chapters.flatMap((chapter) => chapter.blocks)
    .map((block) => (block.content as { runs?: { text?: string }[] } | null)?.runs?.map((run) => run.text ?? '').join('').trim() ?? '')
    .find((text) => text.length > 0) ?? '';
  return { chapterTitles: content.chapters.slice(0, 8).map((chapter) => chapter.title), preview: preview.slice(0, 160) };
}
