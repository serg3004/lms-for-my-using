import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { assessmentEditorContentSchema } from './assessments.schemas.js';

/**
 * PR 543: the versioned description of a test, independent of the screens. It is the only shape a future export
 * (SCORM 1.2, SCORM 2004, xAPI) has to read, so packaging stays packaging and never becomes a rewrite.
 *
 * There is no export here: no packer, no route and no outgoing call. The `export` block is a disabled stub that the
 * future export fills in; it is not shown to anyone and its only legal value today is `enabled: false`.
 */
export const ASSESSMENT_DESCRIPTION_FORMAT = 'lms.assessment';
export const ASSESSMENT_DESCRIPTION_VERSION = 1;

const exportStubSchema = z.object({
  enabled: z.literal(false),
  /** Profiles the export will offer later: `scorm12`, `scorm2004`, `xapi`. Empty until the export exists. */
  profiles: z.array(z.enum(['scorm12', 'scorm2004', 'xapi'])).max(0),
}).strict();

export const assessmentDescriptionSchema = z.object({
  format: z.literal(ASSESSMENT_DESCRIPTION_FORMAT),
  version: z.literal(ASSESSMENT_DESCRIPTION_VERSION),
  /** Settings, screens (presentation), policy and material of the test. */
  settings: assessmentEditorContentSchema.shape.settings,
  /** Questions of every type in their order, with stable identifiers of questions and options. */
  questions: assessmentEditorContentSchema.shape.questions,
  export: exportStubSchema,
}).strict().refine(({ questions }) => {
  const ids = questions.flatMap((question) => [question.id, ...question.options.map((option) => option.id)]);
  return new Set(ids).size === ids.length;
}, 'Duplicate question or option IDs');

export type AssessmentDescription = z.output<typeof assessmentDescriptionSchema>;
export type AssessmentEditorContent = z.output<typeof assessmentEditorContentSchema>;

/** The fields of an assessment row that the editor treats as settings. */
type SettingsSource = Record<keyof AssessmentEditorContent['settings'], unknown> | Record<string, unknown>;
type EditorSource = { assessment: SettingsSource; draft: AssessmentEditorContent | null; questions: unknown[] };

/** A test, as the editor reads it (the author's unpublished draft wins over the stored rows), to its description. */
export function describeAssessment(source: EditorSource): AssessmentDescription {
  const settings: Record<string, unknown> = { ...source.assessment, ...source.draft?.settings };
  // A stored row keeps "no policy" as null; the description leaves the field out.
  if (settings.policy == null) delete settings.policy;
  const content = assessmentEditorContentSchema.parse({
    settings,
    questions: source.draft?.questions ?? source.questions,
  });
  return assessmentDescriptionSchema.parse({
    format: ASSESSMENT_DESCRIPTION_FORMAT,
    version: ASSESSMENT_DESCRIPTION_VERSION,
    settings: content.settings,
    questions: content.questions,
    export: { enabled: false, profiles: [] },
  });
}

/** Description to editor content: the reverse of `describeAssessment`, so that a description can be checked and restored. */
export function assessmentFromDescription(input: unknown): AssessmentEditorContent {
  const description = assessmentDescriptionSchema.parse(input);
  return assessmentEditorContentSchema.parse({ settings: description.settings, questions: description.questions });
}

const storedDraft = z.looseObject({ settings: z.looseObject({}) });

/** A test with unpublished changes keeps its name in the draft too: a rename reaches both. */
export function retitledDraft(draft: Prisma.JsonValue | undefined, title: string | undefined) {
  const parsed = title === undefined ? null : storedDraft.safeParse(draft);
  if (!parsed?.success) return {};
  return { editorDraft: { ...parsed.data, settings: { ...parsed.data.settings, title } } as Prisma.InputJsonValue };
}
