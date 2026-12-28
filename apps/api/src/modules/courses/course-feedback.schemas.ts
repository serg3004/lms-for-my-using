import { z } from 'zod';

export const courseRatingSchema = z.object({ score: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).default('') }).strict();
export const lessonQuestionSchema = z.object({ question: z.string().trim().min(1).max(2000) }).strict();
export const lessonAnswerSchema = z.object({ answer: z.string().trim().min(1).max(4000) }).strict();

export type CourseRatingInput = z.infer<typeof courseRatingSchema>;
