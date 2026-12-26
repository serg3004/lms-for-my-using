import { z } from 'zod';

/** Lesson types whose work a person sends for review. */
export const WORK_KINDS = ['practical', 'photo', 'workplace_check'] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

const safeText = z.string().trim().max(4000).refine((text) =>
  [...text].every((character) => {
    const code = character.codePointAt(0)!;
    return code !== 0 && !(code >= 0xd800 && code <= 0xdfff);
  }));

export const listWorkQuerySchema = z.object({ status: z.enum(['pending', 'reviewed']).default('pending') });
export const submitWorkSchema = z.object({ lessonId: z.guid(), text: safeText.optional() }).strict();
export const acceptWorkSchema = z.object({ score: z.number().int().min(0).max(100), comment: safeText.optional() }).strict();
export const returnWorkSchema = z.object({ score: z.number().int().min(0).max(100).optional(), comment: safeText.optional() }).strict();

export type SubmitWorkInput = z.infer<typeof submitWorkSchema>;
export type AcceptWorkInput = z.infer<typeof acceptWorkSchema>;
export type ReturnWorkInput = z.infer<typeof returnWorkSchema>;
