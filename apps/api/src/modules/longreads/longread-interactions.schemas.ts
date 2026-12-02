import { longreadLanguageSchema } from '@lms/shared/longread-translations';
import { z } from 'zod';

const chapterInput = z.object({
  version: z.number().int().positive(),
  chapter: z.string().min(1).max(200),
  language: longreadLanguageSchema.optional(),
});

export const interactionEvents = ['opened', 'clicked', 'flipped', 'marker', 'step', 'animation'] as const;
export const interactionBatch = chapterInput.extend({
  token: z.string().uuid(),
  sequence: z.number().int().positive().max(2_147_483_647),
  seconds: z.number().int().min(0).max(60),
  lastBlock: z.string().uuid().nullable(),
  events: z.array(z.object({
    blockId: z.string().uuid(),
    event: z.enum(interactionEvents),
    count: z.number().int().min(1).max(100),
  }).strict()).max(100),
}).strict();

export const feedbackChapter = chapterInput.strict();
export const feedbackChapterQuery = chapterInput.extend({ version: z.coerce.number().int().positive() }).strict();
const message = z.string().trim().min(1).max(500);
export const feedbackInput = chapterInput.extend({
  rating: z.enum(['useful', 'unclear']),
  question: message.optional(),
}).strict();
export const replyInput = z.object({ reply: message }).strict();
export const feedbackListQuery = z.object({
  place: z.union([z.literal('all'), z.literal('standalone'), z.string().uuid()]).default('all'),
  language: longreadLanguageSchema.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
}).strict();
