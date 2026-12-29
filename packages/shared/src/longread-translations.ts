import { z } from 'zod';
import { descriptionText } from './checklist-description.js';

export const longreadLanguageSchema = z.enum(['ru', 'en', 'kk', 'zh']);
export const longreadLanguages = longreadLanguageSchema.options;
export type LongreadLanguage = z.infer<typeof longreadLanguageSchema>;

const fieldKey = z.string().max(800).regex(/^[a-zA-Z0-9_/-]+$/);
const translationSchema = z.object({ source: z.string().max(20_000), text: z.string().max(20_000).refine((text) => Boolean(text.trim())) }).strict();
export const longreadTranslationsSchema = z.object({
  primary: longreadLanguageSchema,
  versions: z.partialRecord(longreadLanguageSchema, z.record(fieldKey, translationSchema)),
}).strict().refine(({ primary, versions }) => !versions[primary], { path: ['versions'], message: 'Primary language uses the original text' });
export type LongreadTranslations = z.infer<typeof longreadTranslationsSchema>;
type Fields = NonNullable<LongreadTranslations['versions'][LongreadLanguage]>;

type Chapter = { anchor: string; title: string; hidden?: boolean; cover?: unknown; blocks: readonly Block[] };
type Block = { id?: string; translationId?: string; type: string; schemaVersion: number; title?: string | null; hidden?: boolean; content: unknown };
type Field = { key: string; name: string; source: string; max: number };
type Visitor = (field: Field) => string | undefined;

const textFields = new Set(['title', 'text', 'alt', 'caption', 'label', 'description', 'body', 'front', 'back', 'name', 'hint', 'prefix', 'suffix', 'siteName']);
const richTextLimits: Record<string, number> = {
  quote: 500, exercise: 2000, imagetext: 4000, timeline: 1000, markedimage: 1000, stepsimage: 1000,
};
const plainLimits: Record<string, number> = {
  title: 200, alt: 2000, label: 100, description: 500, front: 300, back: 600,
  name: 40, prefix: 10, suffix: 10, siteName: 100,
};
const specificLimits: Record<string, number> = {
  'continue/label': 60, 'attachments/label': 255, 'timeline/label': 60, 'timeline/title': 150,
  'tabs/title': 100, 'accordion/title': 100, 'stepsimage/title': 150, 'dialogue/text': 600,
  'beforeafter/label': 40, 'gallery/caption': 300, 'image/text': 100, 'reaction/question': 300,
  'chart/title': 150, 'chart/label': 60, 'chart/unit': 20, 'diagram/title': 80, 'diagram/text': 300, 'iconcards/title': 100, 'iconcards/text': 400,
  'panorama/title': 80, 'panorama/label': 60, 'panorama/text': 600,
  'video/question': 300, 'video/label': 200, 'video/explanation': 600,
  'scenario/title': 150, 'scenario/speaker': 40, 'scenario/text': 1000, 'scenario/label': 200, 'scenario/feedback': 600,
};
/** A field of this name holds text; «question» only where a block type names its limit. */
const translatable = (type: string, name: string) => textFields.has(name) || `${type}/${name}` in specificLimits;
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const escapeMarkup = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function translateField(value: unknown, key: string, name: string, max: number, rich: boolean, visit: Visitor) {
  if (typeof value !== 'string') return value;
  const source = rich ? descriptionText(value) : value;
  if (!source.trim()) return value;
  const translated = visit({ key, name, source, max });
  if (translated === undefined) return value;
  return rich && /[<>]/.test(translated) ? `<span>${escapeMarkup(translated)}</span>` : translated;
}

function translateContent(value: unknown, path: string, type: string, visit: Visitor): unknown {
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      const { id, fileId } = record(item);
      const key = id ?? (type === 'attachments' ? fileId : undefined) ?? index;
      return translateContent(item, `${path}/${key}`, type, visit);
    });
  }
  if (!value || typeof value !== 'object') return value;
  const item = record(value);
  if (item.hidden === true || item.kind === 'vtt') return value;
  if (typeof item.type === 'string' && typeof item.schemaVersion === 'number' && typeof item.id === 'string') {
    return translateBlock(item as Block, path, visit);
  }
  return Object.fromEntries(Object.entries(item).map(([name, entry]) => {
    const key = `${path}/${name}`;
    if (!translatable(type, name) || typeof entry !== 'string') return [name, translateContent(entry, key, type, visit)];
    if (name === 'alt' && item.decorative === true) return [name, entry];
    const rich = name === 'body' || name === 'hint' || (name === 'caption' && type !== 'gallery')
      || (name === 'text' && ['timeline', 'markedimage', 'stepsimage'].includes(type));
    const max = specificLimits[`${type}/${name}`] ?? (rich ? (name === 'caption' && type !== 'quote' ? 2000 : richTextLimits[type] ?? 2000) : plainLimits[name] ?? 20_000);
    return [name, translateField(entry, key, name, max, rich, visit)];
  }));
}

function translateBlock<T extends Block>(block: T, path: string, visit: Visitor): T {
  if (block.hidden || block.schemaVersion !== 1) return block;
  return {
    ...block,
    ...(block.title ? { title: translateField(block.title, `${path}/title`, 'title', 200, false, visit) } : {}),
    content: translateContent(block.content, `${path}/content`, block.type, visit),
  };
}

function translateChapter<T extends Chapter>(chapter: T, visit: Visitor): T {
  const path = chapter.anchor;
  return {
    ...chapter,
    title: translateField(chapter.title, `${path}/title`, 'title', 200, false, visit),
    ...(chapter.cover ? { cover: translateContent(chapter.cover, `${path}/cover`, 'image', visit) } : {}),
    blocks: chapter.blocks.map((block) => {
      const id = block.translationId ?? block.id;
      return id ? translateBlock(block, `${path}/${id}`, visit) : block;
    }),
  };
}

export function longreadTranslationFields(chapter: Chapter) {
  const fields: Field[] = [];
  translateChapter(chapter, (field) => { fields.push(field); return undefined; });
  return fields;
}

export function translatedText(fields: Fields, field: Field) {
  const entry = fields[field.key];
  return entry?.source === field.source && entry.text.trim() && entry.text.length <= field.max ? entry.text : undefined;
}

export function incompleteLongreadLanguages(translations: LongreadTranslations, chapters: readonly Chapter[], cover?: unknown) {
  const fields = chapters.filter((chapter) => !chapter.hidden).flatMap(longreadTranslationFields);
  if (cover) translateContent(cover, '/cover', 'image', (field) => { fields.push(field); return undefined; });
  return longreadLanguages.flatMap((language) => {
    const version = translations.versions[language];
    if (!version) return [];
    const missing = fields.filter((field) => !translatedText(version, field)).length;
    return missing ? [{ language, missing }] : [];
  });
}

export function localizeLongread<T extends Chapter>(translations: LongreadTranslations, requested: LongreadLanguage, chapters: T[], cover: unknown) {
  const fields = translations.versions[requested] ?? {};
  const fallbackChapters: string[] = [];
  const localized = chapters.map((chapter) => {
    let incomplete = false;
    const result = translateChapter(chapter, (field) => {
      const value = translatedText(fields, field);
      if (!value) incomplete = true;
      return value;
    });
    if (incomplete) fallbackChapters.push(chapter.anchor);
    return result;
  });
  let fallbackCover = false;
  const localizedCover = translateContent(cover, '/cover', 'image', (field) => {
    const value = translatedText(fields, field);
    if (!value) fallbackCover = true;
    return value;
  });
  return { chapters: localized, cover: localizedCover, fallbackChapters, fallbackCover };
}

export function longreadCoverFields(cover: unknown) {
  const fields: Field[] = [];
  translateContent(cover, '/cover', 'image', (field) => { fields.push(field); return undefined; });
  return fields;
}

/** Restore and exchange allocate new IDs. The language fields follow the same source blocks and nested items. */
export function remapLongreadTranslations(translations: LongreadTranslations, ids: ReadonlyMap<string, string>): LongreadTranslations {
  const versions: LongreadTranslations['versions'] = {};
  for (const language of longreadLanguages) {
    const fields = translations.versions[language];
    if (fields) versions[language] = Object.fromEntries(Object.entries(fields).map(([key, value]) =>
      [key.split('/').map((part) => ids.get(part) ?? part).join('/'), value]));
  }
  return { ...translations, versions };
}
