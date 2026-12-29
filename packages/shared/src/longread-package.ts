import { z } from 'zod';

/**
 * PR 561: the neutral model a published longread version is turned into when it is exported as a learning package
 * (SCORM 1.2, SCORM 2004 or xAPI). Only the model and its limits live here; there is no exporter, no result intake and no
 * screen for it yet. The profile is chosen at export time, so the longread itself never changes for a profile.
 */
export const PACKAGE_PROFILES = ['scorm12', 'scorm2004', 'xapi'] as const;
export type PackageProfile = (typeof PACKAGE_PROFILES)[number];
export const PACKAGE_MODEL_VERSION = 1;
export const MAX_PACKAGE_VIEW_DAYS = 3650;
export const MAX_PACKAGE_PAGES = 100;
export const MAX_PACKAGE_RESOURCES = 2000;

/** Stored with the longread settings; saved and moved with the longread, applied by no one until an exporter exists. */
export const longreadPackageSettingsSchema = z.object({
  /** How many days a learner may open the package after the first launch; null = no term. */
  viewDays: z.number().int().min(1).max(MAX_PACKAGE_VIEW_DAYS).nullable().default(null),
  /** Printing from inside the package is not offered. */
  blockPrint: z.boolean().default(false),
}).strict();
export type LongreadPackageSettings = z.infer<typeof longreadPackageSettingsSchema>;

/**
 * What happens to each block type in a package:
 * - `page`: shown as ordinary page content;
 * - `script`: shown, works with a small script inside the package (no server, no result is reported);
 * - `navigation`: becomes the package's own next/finish control;
 * - `placeholder`: replaced by a short note that the content is available in the system (it needs the server or an outside address).
 */
export const PACKAGE_BLOCK_MODES = ['page', 'script', 'navigation', 'placeholder'] as const;
export type PackageBlockMode = (typeof PACKAGE_BLOCK_MODES)[number];

export const PACKAGE_BLOCK_SUPPORT: Readonly<Record<string, PackageBlockMode>> = {
  paragraph: 'page', heading: 'page', list: 'page', quote: 'page', note: 'page', divider: 'page', code: 'page', table: 'page', columns: 'page', section: 'page',
  image: 'page', audio: 'page', video: 'page', attachments: 'page',
  tabs: 'script', accordion: 'script', flashcards: 'script', timeline: 'script', markedimage: 'script', imagetext: 'script', dialogue: 'script', animation: 'script', character: 'script', gallery: 'script', beforeafter: 'script', counters: 'script', stepsimage: 'script', chart: 'script', diagram: 'script', iconcards: 'script', panorama: 'script', artwork: 'script', scenario: 'script',
  continue: 'navigation',
  exercise: 'placeholder', embed: 'placeholder', linkpreview: 'placeholder', reaction: 'placeholder',
};

/** Why a block does not travel as it is; shown in the limits document and in the export report later. */
export const PACKAGE_PLACEHOLDER_REASONS: Readonly<Record<string, string>> = {
  exercise: 'The test is checked and graded on the server; a package cannot report it back.',
  embed: 'It loads another site, and a package contains no outside links.',
  linkpreview: 'It is a link to another site, and a package contains no outside links.',
  reaction: 'The answers are counted on the server; a package cannot report them back.',
};

export const packageResourceSchema = z.object({
  id: z.string().min(1).max(100),
  kind: z.enum(['image', 'animation', 'video', 'audio', 'file', 'font']),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(127),
  sizeBytes: z.number().int().min(1),
  /** The path inside the package. Always relative: a package never points to an outside address. */
  path: z.string().min(1).max(300).regex(/^(?![a-z][a-z0-9+.-]*:)(?!\/)(?!.*\.\.)[^\\]+$/i, 'The path must be relative and inside the package'),
}).strict();

export const packagePageSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  anchor: z.string().min(1).max(100),
  /** The chapter's blocks by how they travel; a `placeholder` block lists nothing, a resource is listed once per page that uses it. */
  blocks: z.array(z.object({ type: z.string().min(1).max(40), mode: z.enum(PACKAGE_BLOCK_MODES) }).strict()).max(2000),
  resourceIds: z.array(z.string().min(1).max(100)).max(MAX_PACKAGE_RESOURCES),
}).strict();

/** The whole description: one published version becomes pages and resources; the profile only decides the manifest and the report. */
export const longreadPackageModelSchema = z.object({
  modelVersion: z.literal(PACKAGE_MODEL_VERSION),
  profile: z.enum(PACKAGE_PROFILES),
  identifier: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  language: z.enum(['ru', 'en', 'kk', 'zh']),
  settings: longreadPackageSettingsSchema,
  pages: z.array(packagePageSchema).min(1).max(MAX_PACKAGE_PAGES),
  resources: z.array(packageResourceSchema).max(MAX_PACKAGE_RESOURCES),
}).strict().superRefine((model, context) => {
  const ids = new Set(model.resources.map((resource) => resource.id));
  if (ids.size !== model.resources.length) context.addIssue({ code: 'custom', path: ['resources'], message: 'Resource ids must be unique' });
  model.pages.forEach((page, index) => page.resourceIds.forEach((id) => {
    if (!ids.has(id)) context.addIssue({ code: 'custom', path: ['pages', index, 'resourceIds'], message: `Unknown resource ${id}` });
  }));
});
export type LongreadPackageModel = z.infer<typeof longreadPackageModelSchema>;
