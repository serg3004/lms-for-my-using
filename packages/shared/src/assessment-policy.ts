import { z } from 'zod';

export const attemptPolicySchema = z.enum(['best', 'latest', 'average']);
export const assessmentPolicySchema = z.object({
  opensAt: z.iso.datetime().nullable().optional(),
  closesAt: z.iso.datetime().nullable().optional(),
  cooldownHours: z.number().int().min(0).max(2147483647).optional(),
  attemptPolicy: attemptPolicySchema.optional(),
  answerVisibility: z.enum(['never', 'submitted', 'last']).optional(),
  showFeedback: z.boolean().optional(),
  incorrectAnswer: z.enum(['never', 'immediate', 'review']).optional(),
  oneQuestion: z.boolean().optional(),
  preventBacktracking: z.boolean().optional(),
  /** Stage 28.11: lives and a combo on top of the check after each question. */
  gameMode: z.boolean().optional(),
  /** Stage 28.11: seconds for each question; the questions are then asked one at a time without going back. */
  questionSeconds: z.number().int().min(5).max(3600).optional(),
  /** Stage 28.11: the next attempt asks only what was answered wrong; right answers are counted again. */
  retakeMistakesOnly: z.boolean().optional(),
  /** Stage 28.11: how often and how long the employee left the page is written into the attempt. */
  trackPageLeaves: z.boolean().optional(),
  /** PR 571: how a multiple-choice question with the default mode is scored in new attempts; absent means all or nothing. */
  multipleAnswerScoring: z.enum(['all_or_nothing', 'partial']).optional(),
}).strict().refine(({ opensAt, closesAt }) => !opensAt || !closesAt || Date.parse(opensAt) < Date.parse(closesAt));

export type AssessmentPolicy = z.infer<typeof assessmentPolicySchema>;
export type AttemptPolicy = z.infer<typeof attemptPolicySchema>;
export type EffectiveAssessmentResult = { policy: AttemptPolicy; attemptId: string; percentage: number; passed: boolean };

export function requiresLockedAnswers(policy?: AssessmentPolicy | null) {
  return Boolean(policy?.preventBacktracking || policy?.questionSeconds || policy?.incorrectAnswer === 'immediate');
}

export const GAME_LIVES = 3;
export function isGame(policy?: AssessmentPolicy | null) {
  return Boolean(policy?.gameMode && policy.incorrectAnswer === 'immediate');
}
