import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import { readBackground, themeProps } from '../longread-theme/model.js';
import { chapterMoves, readMotion } from '../longread-motion/model.js';
import { chapterContents } from './model.js';
import { heroImage } from './ReaderHero.js';

type Chapter = LongreadReaderDocument['chapters'][number];

/** Which chapters are open and finished, and which one has to be finished to open the next. */
export function chapterAccess(data: LongreadReaderDocument) {
  const allowed = new Set(data.navigation.allowedAnchors);
  const completed = new Set(data.completion?.chapters.filter((item) => item.completedAt).map((item) => item.anchor));
  const prerequisite = data.completion
    ? data.chapters.find((item) => allowed.has(item.anchor) && !completed.has(item.anchor))
    : data.chapters.filter((item) => allowed.has(item.anchor)).at(-1);
  return { allowed, completed, prerequisite };
}

export type ChapterAccess = ReturnType<typeof chapterAccess>;

/** What one chapter looks like under the settings of the longread. */
export function chapterView(data: LongreadReaderDocument, chapter: Chapter) {
  const contents = chapterContents(chapter);
  const motion = readMotion(data.settings.theme);
  return {
    contents,
    hasToc: data.settings.tableOfContents !== 'off' && contents.length > 0,
    look: themeProps(data.settings.theme),
    motion,
    ...chapterMoves(motion, chapter.blocks),
    background: readBackground(chapter.background),
    wide: chapter.blocks.some((block) => block.type === 'section' && block.schemaVersion === 1 && !block.hidden),
    hero: heroImage(data.settings.cover, chapter.cover),
    number: data.chapters.indexOf(chapter) + 1,
  };
}

export type ChapterViewModel = ReturnType<typeof chapterView>;
