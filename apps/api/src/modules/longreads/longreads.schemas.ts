import { z } from 'zod';
import { longreadLanguageSchema, longreadTranslationsSchema } from '@lms/shared/longread-translations';

import { chapterBackgroundSchema, longreadThemeSchema } from '@lms/shared/longread-theme';
import { longreadPackageSettingsSchema } from '@lms/shared/longread-package';
import { blockTypeSchema, imageContentSchema, LONGREAD_SCHEMA_VERSION, validateBlockContent } from './longread-blocks.js';

import { longreadBlockSettingsSchema } from '@lms/shared/longread-theme';

export const MAX_CHAPTERS = 200;
export const MAX_BLOCKS_PER_CHAPTER = 1000;
export const MAX_BLOCKS_PER_DOCUMENT = 5000;

const uuid = z.guid();

export const longreadReaderQuerySchema = z.object({ chapter: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/).optional(), language: longreadLanguageSchema.optional() }).strict();
const anchor = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
/** PR 640: what the author did in the preview window while the conditions are checked. Kept by the window, never stored. */
export const longreadPreviewStateSchema = z.object({
  entered: z.record(anchor, z.number().int().nonnegative()).default({}),
  passed: z.array(uuid).max(500).default([]),
  completed: z.array(anchor).max(MAX_CHAPTERS).default([]),
  answers: z.record(uuid, z.boolean()).default({}),
}).strict();
export type LongreadPreviewState = z.infer<typeof longreadPreviewStateSchema>;
export const longreadPreviewQuerySchema = z.object({
  chapterId: uuid.optional(), chapter: anchor.optional(), check: z.enum(['true']).optional(),
  state: z.string().max(20000).optional(), action: z.enum(['continue', 'complete']).optional(), blockId: uuid.optional(),
}).strict();
export const longreadPositionSchema = z.object({
  version: z.number().int().min(1), chapter: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
  headingIndex: z.number().int().min(0).max(MAX_BLOCKS_PER_CHAPTER - 1).nullable().optional(),
  language: longreadLanguageSchema.optional(),
  scrollFraction: z.number().min(0).max(1).optional(),
  mode: z.enum(['navigate', 'bookmark']).default('navigate'),
  offline: z.object({ userId: uuid, occurredAt: z.number().int().positive().max(8640000000000000), complete: z.literal(true).optional() }).strict().optional(),
}).strict();
export type LongreadPositionInput = z.infer<typeof longreadPositionSchema>;

export const saveBlockSchema = z.object({
  id: uuid.optional(),
  type: blockTypeSchema,
  title: z.string().trim().max(200).nullable().optional(),
  hidden: z.boolean().optional(),
  schemaVersion: z.number().int().min(1).max(1000).default(LONGREAD_SCHEMA_VERSION),
  content: z.unknown(),
  settings: longreadBlockSettingsSchema.optional(),
}).strict();

export const saveChapterSchema = z.object({
  id: uuid.optional(),
  title: z.string().trim().min(1).max(200),
  hidden: z.boolean().default(false),
  cover: imageContentSchema.nullable().optional(),
  /** PR 557: background colour of the chapter (light enough for the page text); null/absent = none. */
  background: chapterBackgroundSchema.nullable().optional(),
  blocks: z.array(saveBlockSchema).max(MAX_BLOCKS_PER_CHAPTER),
}).strict();

export const anchoredChapterSchema = saveChapterSchema.extend({
  anchor: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
});

const localizedBlockSchema = saveBlockSchema.extend({ content: z.record(z.string(), z.json()) }).superRefine((block, ctx) => {
  const result = validateBlockContent(block.type, block.content, block.id);
  if (!result.ok) ctx.addIssue({ code: 'custom', path: ['content'], message: result.message });
});
const localizedChapterSchema = anchoredChapterSchema.extend({
  blocks: z.array(localizedBlockSchema).max(MAX_BLOCKS_PER_CHAPTER),
});

const languageVersionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  chapters: z.array(localizedChapterSchema).min(1).max(MAX_CHAPTERS)
    .refine((chapters) => chapters.reduce((count, chapter) => count + chapter.blocks.length, 0) <= MAX_BLOCKS_PER_DOCUMENT),
}).strict();

/** Reader settings; the reader itself arrives in PR 385, the values are stored and validated from the start. */
export const longreadSettingsSchema = z.object({
  readingOrder: z.enum(['free', 'sequential']).default('free'),
  requiredChapters: z.number().int().min(0).max(MAX_CHAPTERS).default(0),
  tableOfContents: z.enum(['expanded', 'collapsed', 'off']).default('expanded'),
  direction: z.enum(['ltr', 'rtl']).default('ltr'),
  translations: longreadTranslationsSchema.optional(),
  languageVersions: z.partialRecord(z.enum(['ru', 'en', 'kk', 'zh']), languageVersionSchema).optional(),
  allowCopy: z.boolean().default(true),
  /** Words explained on press. A row still being typed may be empty; readers see only finished ones. */
  /** Stage 28.11: a certificate for reading the longread on its own; `months` of validity, 0 = unlimited. */
  certificate: z.object({ months: z.number().int().min(0).max(120) }).strict().optional(),
  glossary: z.array(z.object({ term: z.string().max(200), definition: z.string().max(500) }).strict()).max(100).optional(),
  allowPrint: z.boolean().default(false),
  slides: z.boolean().optional(),
  chapterTransition: z.enum(['none', 'fade']).optional(),
  chapterReward: z.boolean().optional(),
  /** PR 561: for a later SCORM/xAPI package (view term, no printing); stored and carried with the longread, applied by no one yet. */
  package: longreadPackageSettingsSchema.optional(),
  cover: imageContentSchema.nullable().optional(),
  /** PR 557: accent colour and fonts; absent = the plain look. */
  theme: longreadThemeSchema.optional(),
  /** PR 555: the longread is graded by one of its tests (its last final result) or not graded at all (the default). */
  grading: z.object({ mode: z.enum(['none', 'test']).default('none'), assessmentId: uuid.nullable().default(null) }).strict().optional(),
}).strict();
export type LongreadSettings = z.infer<typeof longreadSettingsSchema>;

/** The whole draft in one atomic save (autosave): `revision` is the revision the client edited. */
export const saveLongreadSchema = z.object({
  revision: z.number().int().min(1),
  settings: longreadSettingsSchema.optional(),
  chapters: z.array(saveChapterSchema).min(1).max(MAX_CHAPTERS),
}).strict();
export type SaveLongreadInput = z.infer<typeof saveLongreadSchema>;
