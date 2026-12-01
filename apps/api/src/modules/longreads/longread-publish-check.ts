import type { LongreadBlockSettings, LongreadImageWarning } from '@lms/shared/longread-theme';
import type { z } from 'zod';
import type { imageContentSchema } from './longread-blocks.js';
import { isKnownBlockType, validateBlockContent } from './longread-blocks.js';

export type SnapshotBlock = { id?: string; question?: import('./longread-exercise-snapshot.js').FrozenQuestion; type: string; schemaVersion: number; content: unknown; settings?: LongreadBlockSettings; title?: string | null; hidden?: boolean };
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

/** Locations use the order in the draft, including the positions of skipped hidden blocks. */
export function imageDescriptionWarnings(chapters: SnapshotChapter[], cover?: SnapshotChapter['cover'] | null): LongreadImageWarning[] {
  const warnings: LongreadImageWarning[] = [];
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
      if (!block.hidden && (block.type === 'image' || block.type === 'animation') && needsDescription(block.content)) warnings.push({ code, ...where, blockIndex });
    });
  });
  return warnings;
}
