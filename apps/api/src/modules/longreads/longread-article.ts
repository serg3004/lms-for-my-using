import { randomUUID } from 'node:crypto';
import { embedWatchUrl, embedSourceSchema } from '@lms/shared/longread-media';
import { plainText } from '@lms/shared/rich-text';
import { formatCounterValue } from '@lms/shared/longread-visual';

import { KNOWN_BLOCK_TYPES, validateBlockContent } from './longread-blocks.js';

/**
 * PR 562: the neutral article a longread version is turned into for a future "Knowledge base" module. It carries chapters as
 * sections and plain blocks only, with no course, lesson, progress, test or reader setting. The conversion is a pure function
 * of the version's content; nothing here reads or writes the database, and no Knowledge base exists yet.
 * Rules: see docs/contracts/LONGREAD_ARTICLE_FORMAT.md.
 */
export const ARTICLE_FORMAT = 'lms.article';
export const ARTICLE_VERSION = 1;
export const ARTICLE_LANGUAGES = ['ru', 'en', 'kk', 'zh'] as const;
export type ArticleLanguage = (typeof ARTICLE_LANGUAGES)[number];

/** Block types an article may hold; their content is exactly the longread block content of the same type. */
export const ARTICLE_BLOCK_TYPES = ['paragraph', 'heading', 'list', 'quote', 'note', 'divider', 'code', 'table', 'image', 'attachments', 'audio', 'video'] as const;
export type ArticleBlockType = (typeof ARTICLE_BLOCK_TYPES)[number];
export type ArticleBlock = { type: ArticleBlockType; content: Record<string, unknown> };
export type ArticleSection = { title: string; anchor: string; blocks: ArticleBlock[] };

/** What happens to each longread block type. `kept` = as it is; `flattened` = its contents in reading order; `described` = replaced by text; `dropped` = nothing remains. */
export type ArticleRule = 'kept' | 'flattened' | 'described' | 'dropped';
export const ARTICLE_RULES: Readonly<Record<string, ArticleRule>> = {
  paragraph: 'kept', heading: 'kept', list: 'kept', quote: 'kept', note: 'kept', divider: 'kept', code: 'kept', table: 'kept',
  image: 'kept', attachments: 'kept', audio: 'kept', video: 'kept',
  section: 'flattened', columns: 'flattened', tabs: 'flattened', accordion: 'flattened',
  flashcards: 'described', timeline: 'described', markedimage: 'described', imagetext: 'described', dialogue: 'described', animation: 'described', character: 'described',
  gallery: 'described', beforeafter: 'described', counters: 'described', stepsimage: 'described', chart: 'described', diagram: 'described', iconcards: 'described', panorama: 'described', artwork: 'described',
  linkpreview: 'described', embed: 'described', exercise: 'described', reaction: 'described', scenario: 'described',
  continue: 'dropped',
};

export type Article = {
  format: typeof ARTICLE_FORMAT; version: typeof ARTICLE_VERSION; language: ArticleLanguage; title: string; sections: ArticleSection[];
  /** One entry per block that did not travel as it was, so a person can see what changed; no text of the block. */
  report: { section: number; type: string; rule: Exclude<ArticleRule, 'kept'> | 'invalid' | 'unknown' }[];
};

const LABELS: Record<ArticleLanguage, { exercise: string; video: string }> = {
  ru: { exercise: 'Упражнение', video: 'Видео' },
  en: { exercise: 'Exercise', video: 'Video' },
  kk: { exercise: 'Жаттығу', video: 'Бейне' },
  zh: { exercise: '练习', video: '视频' },
};

type Source = { type: string; content: unknown; hidden?: boolean };
type SourceChapter = { title: string; anchor: string; hidden?: boolean; blocks: Source[] };

const text = (value: unknown) => plainText(typeof value === 'string' ? value : '').replace(/\s+/g, ' ').trim();
const para = (value: string): ArticleBlock => ({ type: 'paragraph', content: { runs: [{ text: value }] } });
const link = (label: string, href: string): ArticleBlock => ({ type: 'paragraph', content: { runs: [{ text: label || href, href }] } });
const list = (ordered: boolean, items: string[]): ArticleBlock => ({ type: 'list', content: { ordered, items: items.map((item) => ({ level: 1, runs: [{ text: item }] })) } });
const heading = (value: string, level: 1 | 2 | 3 = 3): ArticleBlock => ({ type: 'heading', content: { level, runs: [{ text: value }] } });
const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {});
const asArray = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(asRecord) : []);
const join = (...parts: string[]) => parts.filter(Boolean).join('. ');
const image = (content: Record<string, unknown>): ArticleBlock => ({ type: 'image', content: { fileId: content['fileId'] ?? null, alt: content['alt'] ?? '', caption: '', width: 100, align: 'center' } });

/** Blocks that travel as one paragraph or one list. */
const DESCRIBED: Record<string, (content: Record<string, unknown>) => ArticleSection['blocks']> = {
  flashcards: (content) => [list(false, asArray(content['cards']).map((card) => `${text(card['front'])} — ${text(card['back'])}`))],
  timeline: (content) => [list(true, asArray(content['events']).map((event) => `${text(event['label'])} — ${join(text(event['title']), text(event['text']))}`))],
  character: (content) => [para(text(content['alt']))],
  chart: (content) => [...(text(content['title']) ? [para(text(content['title']))] : []), list(false, asArray(content['items']).map((item) => `${text(item['label'])} — ${String(item['value'])} ${text(content['unit'])}`.trim()))],
  diagram: (content) => [list(true, asArray(content['items']).map((item) => join(text(item['title']), text(item['text']))))],
  iconcards: (content) => [list(false, asArray(content['items']).map((item) => join(text(item['title']), text(item['text']))))],
  panorama: (content) => [list(false, asArray(content['scenes']).map((scene) => join(text(scene['title']), asArray(scene['points']).map((point) => join(text(point['label']), text(point['text']))).join('; '))))],
  artwork: (content) => { const words = join(text(content['alt']), text(content['caption'])); return words ? [para(words)] : []; },
  reaction: (content) => [para([content['question'], ...(Array.isArray(content['emojis']) ? content['emojis'] : [])].map(text).join(' '))],
  scenario: (content) => [
    ...(text(content['title']) ? [para(text(content['title']))] : []),
    list(true, asArray(content['steps']).map((step) => [
      text(step['speaker']) ? `${text(step['speaker'])}: ${text(step['text'])}` : text(step['text']),
      asArray(step['choices']).map((choice) => `${text(choice['label'])}${text(choice['feedback']) ? ` (${text(choice['feedback'])})` : ''}`).join('; '),
    ].filter(Boolean).join(' — '))),
  ],
};

function convert(block: Source, language: ArticleLanguage, report: Article['report'], section: number, out: ArticleBlock[]): void {
  if (block.hidden) return;
  const rule = ARTICLE_RULES[block.type];
  if (!(KNOWN_BLOCK_TYPES as readonly string[]).includes(block.type) || !rule) { report.push({ section, type: block.type, rule: 'unknown' }); return; }
  const checked = validateBlockContent(block.type, block.content);
  if (!checked.ok) { report.push({ section, type: block.type, rule: 'invalid' }); return; }
  const content = checked.content;
  if (rule === 'kept') {
    // A video that is a link to a file or a public address keeps its own payload; the article reader decides how to show it.
    out.push({ type: block.type as ArticleBlockType, content });
    return;
  }
  report.push({ section, type: block.type, rule });
  switch (block.type) {
    case 'continue': return;
    case 'section':
      for (const inner of asArray(content['blocks'])) convert(inner as Source, language, report, section, out);
      return;
    case 'columns':
      for (const column of asArray(content['columns'])) for (const inner of asArray(column['blocks'])) convert(inner as Source, language, report, section, out);
      return;
    case 'tabs': case 'accordion':
      for (const item of asArray(content['items'])) {
        if (text(item['title'])) out.push(heading(text(item['title'])));
        for (const inner of asArray(item['blocks'])) convert(inner as Source, language, report, section, out);
      }
      return;
    case 'animation':
      // A knowledge-base article is static: a picture stays a picture, a Lottie or a video is replaced by its description.
      if (content['kind'] === 'image') out.push(image(content)); else if (text(content['alt'])) out.push(para(text(content['alt'])));
      return;
    case 'gallery':
      for (const item of asArray(content['items'])) out.push({ type: 'image', content: { fileId: item['fileId'] ?? null, alt: item['decorative'] === true ? '' : item['alt'] ?? '', caption: text(item['caption']), width: 100, align: 'center' } });
      return;
    case 'beforeafter':
      for (const side of ['before', 'after'] as const) {
        const item = (content[side] && typeof content[side] === 'object' ? content[side] : {}) as Record<string, unknown>;
        out.push(image(item));
        if (text(item['label'])) out.push(para(text(item['label'])));
      }
      return;
    case 'counters':
      out.push(list(false, asArray(content['items']).map((item) => { const decimals = Number(item['decimals']) || 0; return `${text(item['label'])} — ${formatCounterValue({ value: Number(item['value']), decimals, prefix: text(item['prefix']), suffix: text(item['suffix']) })}${item['kind'] === 'ring' ? ` / ${Number(item['max'])}` : ''}`; })));
      return;
    case 'stepsimage':
      for (const step of asArray(content['steps'])) {
        out.push(heading(text(step['title'])));
        if (text(step['text'])) out.push(para(text(step['text'])));
        if (step['fileId']) out.push({ type: 'image', content: { fileId: step['fileId'], alt: step['decorative'] === true ? '' : step['alt'] ?? '', caption: '', width: 100, align: 'center' } });
      }
      return;
    case 'markedimage': {
      out.push(image(content));
      const markers = asArray(content['markers']).map((marker) => `${text(marker['label'])}${text(marker['text']) ? `: ${text(marker['text'])}` : ''}`);
      if (markers.length) out.push(list(false, markers));
      return;
    }
    case 'imagetext': {
      out.push(image(content));
      if (text(content['title'])) out.push(heading(text(content['title'])));
      if (text(content['body'])) out.push(para(text(content['body'])));
      const items = (Array.isArray(content['items']) ? content['items'] : []).map(text).filter(Boolean);
      if (items.length) out.push(list(false, items));
      return;
    }
    case 'dialogue': {
      const names = new Map(asArray(content['characters']).map((character) => [String(character['id']), text(character['name'])]));
      for (const line of asArray(content['lines'])) out.push(para(`${names.get(String(line['characterId'])) ?? ''}: ${text(line['text'])}`));
      return;
    }
    case 'linkpreview': {
      const url = typeof content['url'] === 'string' ? content['url'] : null;
      if (url) out.push(link(text(content['title']) || url, url));
      if (text(content['description'])) out.push(para(text(content['description'])));
      return;
    }
    case 'embed': {
      const source = embedSourceSchema.safeParse(content['source']);
      if (source.success) out.push(link(`${LABELS[language].video}: ${text(content['caption']) || embedWatchUrl(source.data)}`, embedWatchUrl(source.data)));
      return;
    }
    case 'exercise': {
      const hint = text(content['hint']);
      out.push({ type: 'note', content: { tone: 'info', runs: [{ text: hint ? `${LABELS[language].exercise}. ${hint}` : LABELS[language].exercise }] } });
      return;
    }
    default: DESCRIBED[block.type]?.(content).forEach((described) => out.push(described));
  }
}

/** Turns the content of one published version into an article. Hidden chapters and hidden blocks are left out, as for a reader. */
export function longreadToArticle(input: { title: string; chapters: SourceChapter[] }, language: ArticleLanguage = 'ru'): Article {
  const report: Article['report'] = [];
  const sections: ArticleSection[] = [];
  for (const chapter of input.chapters) {
    if (chapter.hidden) continue;
    const blocks: ArticleBlock[] = [];
    const index = sections.length;
    for (const block of chapter.blocks) convert(block, language, report, index, blocks);
    sections.push({ title: chapter.title, anchor: chapter.anchor, blocks });
  }
  return { format: ARTICLE_FORMAT, version: ARTICLE_VERSION, language, title: input.title, sections, report };
}

/** The other way: an article becomes chapters of the longread format (new block ids), so it can be saved as a longread or compared. */
export function articleToLongread(article: Article, newId: () => string = randomUUID) {
  return {
    title: article.title,
    chapters: article.sections.map((section) => ({
      title: section.title, hidden: false, anchor: section.anchor,
      blocks: section.blocks.map((block) => ({ id: newId(), type: block.type, schemaVersion: 1, content: block.content })),
    })),
  };
}
