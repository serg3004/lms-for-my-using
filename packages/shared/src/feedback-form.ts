import { z } from 'zod';

/**
 * PR 544: a short form of questions (the feedback form of a test). It knows nothing about tests, so the future "Опросы"
 * module can keep the same questions and templates.
 */
export const FEEDBACK_MAX_QUESTIONS = 20;
export const FEEDBACK_MAX_OPTIONS = 10;
export const FEEDBACK_TEXT_MAX = 2000;
export const feedbackQuestionTypes = ['stars', 'scale', 'yes_no', 'choice', 'text'] as const;
export type FeedbackQuestionType = typeof feedbackQuestionTypes[number];

const base = {
  id: z.guid(),
  text: z.string().trim().min(1).max(300),
  required: z.boolean().default(false),
};
export const feedbackQuestionSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('stars') }).strict(),
  z.object({ ...base, type: z.literal('scale'), max: z.union([z.literal(5), z.literal(10)]) }).strict(),
  z.object({ ...base, type: z.literal('yes_no') }).strict(),
  z.object({
    ...base, type: z.literal('choice'), multiple: z.boolean().default(false),
    options: z.array(z.object({ id: z.guid(), text: z.string().trim().min(1).max(200) }).strict()).min(2).max(FEEDBACK_MAX_OPTIONS),
  }).strict(),
  z.object({ ...base, type: z.literal('text') }).strict(),
]);
export type FeedbackQuestion = z.infer<typeof feedbackQuestionSchema>;

const uniqueIds = (questions: FeedbackQuestion[]) => new Set(questions.map(({ id }) => id)).size === questions.length
  && questions.every((question) => question.type !== 'choice' || new Set(question.options.map(({ id }) => id)).size === question.options.length);

/** What a template carries and what a test keeps: a title, the thanks, whether it may be skipped and the questions. */
export const feedbackFormSchema = z.object({
  title: z.string().trim().max(200).default(''),
  thanks: z.string().trim().max(1000).default(''),
  /** When true the employee cannot skip the form after the test. */
  required: z.boolean().default(false),
  questions: z.array(feedbackQuestionSchema).max(FEEDBACK_MAX_QUESTIONS).refine(uniqueIds),
}).strict();
export type FeedbackForm = z.infer<typeof feedbackFormSchema>;

/** The form of one test: the switch and the form. A test without one has the form off. */
export const assessmentFeedbackSchema = feedbackFormSchema.extend({ enabled: z.boolean() }).strict()
  .refine(({ enabled, questions }) => !enabled || questions.length > 0);
export type AssessmentFeedback = z.infer<typeof assessmentFeedbackSchema>;

export const feedbackTemplateInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  form: feedbackFormSchema,
}).strict();
export type FeedbackTemplateInput = z.infer<typeof feedbackTemplateInputSchema>;

export type FeedbackAnswerValue = number | boolean | string | string[];
export type FeedbackAnswers = Record<string, FeedbackAnswerValue>;
export const feedbackAnswersInputSchema = z.object({
  answers: z.record(z.guid(), z.union([z.number(), z.boolean(), z.string().max(FEEDBACK_TEXT_MAX), z.array(z.guid()).max(FEEDBACK_MAX_OPTIONS)])),
}).strict();

/**
 * Checks the answers against the form and returns only what is valid: unknown questions are rejected, an empty text is
 * dropped, and a missing answer to a required question is an error. Returns `null` when something does not fit.
 */
export function cleanFeedbackAnswers(form: Pick<FeedbackForm, 'questions'>, answers: FeedbackAnswers): FeedbackAnswers | null {
  const byId = new Map(form.questions.map((question) => [question.id, question] as const));
  // A Map, not an object keyed by the caller's ids: no answer can name a property such as `__proto__`.
  const clean = new Map<string, FeedbackAnswerValue>();
  for (const [id, value] of Object.entries(answers)) {
    const question = byId.get(id);
    if (!question) return null;
    switch (question.type) {
      case 'stars':
        if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) return null;
        clean.set(id, value); break;
      case 'scale':
        if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > question.max) return null;
        clean.set(id, value); break;
      case 'yes_no':
        if (typeof value !== 'boolean') return null;
        clean.set(id, value); break;
      case 'choice': {
        const picked = Array.isArray(value) ? value : typeof value === 'string' ? [value] : null;
        if (!picked || new Set(picked).size !== picked.length || (!question.multiple && picked.length > 1)) return null;
        if (picked.some((option) => !question.options.some((item) => item.id === option))) return null;
        if (picked.length) clean.set(id, question.multiple ? picked : picked[0]!);
        break;
      }
      case 'text':
        if (typeof value !== 'string') return null;
        if (value.trim()) clean.set(id, value.trim());
        break;
    }
  }
  for (const question of form.questions) if (question.required && !clean.has(question.id)) return null;
  return Object.fromEntries(clean);
}
