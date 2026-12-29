import { appearanceContrast } from '@lms/shared/checklist-appearance';
import { vttCueText } from '@lms/shared/longread-media';
import { imageTextContentSchema } from '@lms/shared/longread-visual';
import { descriptionRuns } from '@lms/shared/checklist-description';
import { longreadSectionSchema, sectionMediaTextReadable, THEME_INK, THEME_MIN_CONTRAST, THEME_PAPER, type LongreadBlockSettings, type LongreadPublishWarning } from '@lms/shared/longread-theme';
import type { z } from 'zod';
import type { imageContentSchema } from './longread-blocks.js';
import { isKnownBlockType, validateBlockContent } from './longread-blocks.js';

export type SnapshotBlock = { id?: string; metricId?: string; translationId?: string; question?: import('./longread-exercise-snapshot.js').FrozenQuestion; type: string; schemaVersion: number; content: unknown; settings?: LongreadBlockSettings; title?: string | null; hidden?: boolean };
export type SnapshotChapter = { title: string; anchor: string; hidden: boolean; cover?: z.infer<typeof imageContentSchema>; background?: string; blocks: SnapshotBlock[] };
export type PublishRefusalCode = 'empty_document' | 'unknown_block' | 'invalid_block' | 'broken_link' | 'required_chapters_exceed_visible' | 'file_unavailable' | 'question_unavailable' | 'grading_test_missing';
export type PublishRefusal = { code: PublishRefusalCode; message: string; chapter?: string; blockIndex?: number };

/** All `href` values of a block, wherever they sit in its content (runs, table cells, nested blocks). */
function collectHrefs(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((item) => collectHrefs(item, found));
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'href' && typeof item === 'string') found.push(item);
      else collectHrefs(item, found);
    }
  }
  return found;
}

/**
 * Reasons why a draft cannot be published; an empty list means it can. Media and question blocks (PR 386-389) add their
 * own checks through the same list, so the publish endpoint and the pre-check always agree.
 */
export function checkPublishable(chapters: SnapshotChapter[], settings: { requiredChapters?: number; grading?: { mode: 'none' | 'test'; assessmentId: string | null } }): PublishRefusal[] {
  const refusals: PublishRefusal[] = [];
  const visible = chapters.filter((chapter) => !chapter.hidden);
  if (!visible.some((chapter) => chapter.blocks.some((block) => !block.hidden))) {
    refusals.push({ code: 'empty_document', message: 'A longread needs at least one visible chapter with content' });
  }
  if ((settings.requiredChapters ?? 0) > visible.length) {
    refusals.push({ code: 'required_chapters_exceed_visible', message: 'Required chapters exceed the number of visible chapters' });
  }

  if (settings.grading?.mode === 'test') {
    const tests = new Set(visible.flatMap((chapter) => chapter.blocks.filter((block) => block.type === 'exercise' && !block.hidden).map((block) => block.question?.assessment.id)));
    if (!settings.grading.assessmentId || !tests.has(settings.grading.assessmentId)) {
      refusals.push({ code: 'grading_test_missing', message: 'The test the longread is graded by is not used in a visible exercise' });
    }
  }

  const anchors = new Set(chapters.map((chapter) => chapter.anchor));
  for (const chapter of chapters) {
    chapter.blocks.forEach((block, blockIndex) => {
      const where = { chapter: chapter.title, blockIndex };
      if (!isKnownBlockType(block.type)) {
        refusals.push({ code: 'unknown_block', message: `Block type "${block.type}" is not supported by this server`, ...where });
        return;
      }
      const result = validateBlockContent(block.type, block.content);
      if (!result.ok) {
        refusals.push({ code: 'invalid_block', message: result.message, ...where });
        return;
      }
      for (const href of collectHrefs(block.content)) {
        if (href.startsWith('#') && !anchors.has(href.slice(1))) {
          refusals.push({ code: 'broken_link', message: `Link ${href} points to a missing chapter`, ...where });
        }
      }
    });
  }
  return refusals;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function isSnapshotBlock(value: unknown): value is SnapshotBlock {
  return typeof record(value).type === 'string';
}

export function childGroups(block: Pick<SnapshotBlock, 'type' | 'content'>): SnapshotBlock[][] {
  const content = record(block.content);
  if (block.type === 'section') return Array.isArray(content.blocks) ? [content.blocks.filter(isSnapshotBlock)] : [];
  const groups = block.type === 'columns' ? content.columns : content.items;
  if (!['columns', 'tabs', 'accordion'].includes(block.type) || !Array.isArray(groups)) return [];
  return groups.map((group) => record(group).blocks).filter(Array.isArray).map((blocks) => blocks.filter(isSnapshotBlock));
}

function containsBlock(block: SnapshotBlock, match: (block: SnapshotBlock) => boolean): boolean {
  return !block.hidden && (match(block) || childGroups(block).some((group) => group.some((child) => containsBlock(child, match))));
}

/** PR 594: the pictures inside one block of a gallery, «before and after», steps or a scenario, each judged like a single picture. */
function groupedImages(block: SnapshotBlock): unknown[] {
  const content = block.content as Record<string, unknown> | undefined;
  if (block.type === 'gallery') return Array.isArray(content?.items) ? content.items : [];
  if (block.type === 'beforeafter') return [content?.before, content?.after];
  if (block.type === 'stepsimage' || block.type === 'scenario') return Array.isArray(content?.steps) ? content.steps : [];
  if (block.type === 'panorama') return Array.isArray(content?.scenes) ? content.scenes : [];
  return [];
}

/** Locations use the order in the draft, including the positions of skipped hidden blocks. */
export function imageDescriptionWarnings(chapters: SnapshotChapter[], cover?: SnapshotChapter['cover'] | null): LongreadPublishWarning[] {
  const warnings: LongreadPublishWarning[] = [];
  const needsDescription = (value: unknown) => {
    if (!value || typeof value !== 'object') return false;
    const image = value as Partial<NonNullable<SnapshotChapter['cover']>>;
    return !!image.fileId && image.decorative !== true && !(typeof image.alt === 'string' && image.alt.trim());
  };
  const code = 'missing_image_description';
  if (needsDescription(cover)) warnings.push({ code });
  chapters.forEach((chapter, chapterIndex) => {
    if (chapter.hidden) return;
    const where = { chapter: chapter.title, chapterIndex };
    if (needsDescription(chapter.cover)) warnings.push({ code, ...where });
    chapter.blocks.forEach((block, blockIndex) => {
      if (containsBlock(block, (item) => (['image', 'animation', 'markedimage', 'imagetext'].includes(item.type) && needsDescription(item.content)) || groupedImages(item).some(needsDescription))) warnings.push({ code, ...where, blockIndex });
    });
  });
  return warnings;
}

/** Check visible sections using a worst-case image pixel, including the video poster and every frame. */
export function sectionContrastWarnings(chapters: SnapshotChapter[]): LongreadPublishWarning[] {
  const warnings: LongreadPublishWarning[] = [];

  // Theme colours can change with the reader's theme. A custom foreground cannot be guaranteed against that palette.
  const uncertain = (dim: number | null, color?: string) => dim === null ? !!color : !sectionMediaTextReadable(dim, color);

  function inspect(value: unknown, dim?: number | null): boolean {
    if (Array.isArray(value)) return value.some((item) => inspect(item, dim));
    if (!value || typeof value !== 'object') return false;
    const item = value as Record<string, unknown>;
    if (item.hidden === true) return false;
    if (item.type === 'section') {
      const parsed = longreadSectionSchema.safeParse(item.content);
      if (!parsed.success) return false;
      const { background, blocks } = parsed.data;
      return inspect(blocks, background.kind === 'image' || background.kind === 'video' ? background.dim : null);
    }
    // A run with its own colour does not inherit the section foreground.
    if (dim !== undefined && typeof item.text === 'string' && item.text.trim()) {
      return uncertain(dim, typeof item.color === 'string' ? item.color : undefined);
    }
    if (dim !== undefined) {
      if ([item.title, item.code].some((text) => typeof text === 'string' && text.trim()) && uncertain(dim)) return true;
      if (typeof item.caption === 'string' && descriptionRuns(item.caption).some((run) => run.text.trim() && uncertain(dim, run.color))) return true;
    }
    return Object.values(item).some((child) => inspect(child, dim));
  }

  chapters.forEach((chapter, chapterIndex) => {
    if (chapter.hidden) return;
    chapter.blocks.forEach((block, blockIndex) => {
      if (inspect(block)) warnings.push({ code: 'section_contrast', chapter: chapter.title, chapterIndex, blockIndex });
    });
  });
  return warnings;
}

const genericLink = /^(?:click here|here|link|read more|more|learn more|нажмите здесь|здесь|тут|ссылка|подробнее|осында|мына жерді басыңыз|сілтеме|толығырақ|点击这里|这里|链接|阅读更多|了解更多)[\s.!?…。，！？]*$/iu;

function unclearLink(label: string, href: string): boolean {
  const name = label.trim();
  return !name || name === href || /^(?:https?:\/\/|www\.)\S+$/i.test(name) || genericLink.test(name);
}

function inspectText(value: unknown, matches: (text: string, color?: string, href?: string) => boolean): boolean {
  if (Array.isArray(value)) return value.some((child) => inspectText(child, matches));
  if (!value || typeof value !== 'object') return false;
  const item = record(value);
  if (item.hidden === true) return false;
  if (typeof item.text === 'string' && matches(item.text, typeof item.color === 'string' ? item.color : undefined, typeof item.href === 'string' ? item.href : undefined)) return true;
  return Object.entries(item).some(([key, child]) =>
    key === 'blocks' ? false : typeof child === 'string'
      ? ['caption', 'body', 'text'].includes(key) && descriptionRuns(child).some((run) => matches(run.text, run.color))
      : inspectText(child, matches));
}

function overlayContrast(block: SnapshotBlock): boolean {
  if (block.type !== 'imagetext') return false;
  const parsed = imageTextContentSchema.safeParse(block.content);
  if (!parsed.success) return false;
  const { fileId, title, body, items, shade, textColor } = parsed.data;
  if (!fileId || !(title || descriptionRuns(body).some((run) => run.text.trim()) || items.length)) return false;
  if (textColor === 'light') return !sectionMediaTextReadable(shade);
  const darkest = Math.floor(255 * shade / 100).toString(16).padStart(2, '0');
  return appearanceContrast('#111827', `#${darkest.repeat(3)}`) < THEME_MIN_CONTRAST;
}

function missingVideoTranscript({ type, content }: SnapshotBlock): boolean {
  if (type !== 'video' && type !== 'embed') return false;
  const item = record(content);
  if (!(item.fileId || item.url || (type === 'embed' && item.source))) return false;
  const transcript = record(item.transcript);
  if (typeof transcript.text !== 'string') return true;
  return transcript.kind === 'vtt' ? !vttCueText(transcript.text) : !transcript.text.trim();
}

export function accessibilityWarnings(chapters: SnapshotChapter[], cover?: SnapshotChapter['cover'] | null): LongreadPublishWarning[] {
  const warnings = [...imageDescriptionWarnings(chapters, cover), ...sectionContrastWarnings(chapters)];
  chapters.forEach((chapter, chapterIndex) => {
    if (chapter.hidden) return;
    let headingLevel = 2;
    chapter.blocks.forEach((block, blockIndex) => {
      if (block.hidden) return;
      const add = (code: LongreadPublishWarning['code']) => warnings.push({ code, chapter: chapter.title, chapterIndex, blockIndex });
      let skippedHeading = false;
      function checkHeadings(item: SnapshotBlock, previous: number): number {
        if (item.hidden) return previous;
        const level = record(item.content).level;
        if (item.type === 'heading' && (level === 1 || level === 2 || level === 3)) {
          const next = Math.max(3, level + 1);
          if (next > previous + 1) skippedHeading = true;
          return next;
        }
        // A section is always read in sequence. Tabs and other groups have independent content.
        if (item.type === 'section') return (childGroups(item)[0] ?? []).reduce((level, child) => checkHeadings(child, level), previous);
        childGroups(item).forEach((group) => group.reduce((level, child) => checkHeadings(child, level), previous));
        return previous;
      }
      headingLevel = checkHeadings(block, headingLevel);
      if (skippedHeading) add('heading_order');
      if (containsBlock(block, missingVideoTranscript)) add('missing_video_transcript');
      if (containsBlock(block, (item) => {
        const content = record(item.content);
        return inspectText(content, (text, _color, href) => href !== undefined && unclearLink(text, href))
          || (item.type === 'linkpreview' && typeof content.url === 'string' && unclearLink(String(content.title ?? ''), content.url));
      })) add('link_text');
      const bodyBackground = chapter.background ?? THEME_PAPER;
      if ((chapter.background && appearanceContrast(THEME_INK, bodyBackground) < THEME_MIN_CONTRAST)
        || containsBlock(block, (item) => {
          if (item.type === 'section') return false;
          if (overlayContrast(item)) return true;
          const content = record(item.content);
          return inspectText(content, (text, color) => Boolean(text.trim() && color && /^#[a-f0-9]{6}$/i.test(color)
            && (item.settings?.background || appearanceContrast(color, bodyBackground) < THEME_MIN_CONTRAST
                || appearanceContrast(color, '#0f1218') < THEME_MIN_CONTRAST)));
        })) add('text_contrast');
    });
  });
  return warnings;
}
