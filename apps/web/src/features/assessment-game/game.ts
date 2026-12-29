import { GAME_LIVES, isGame, type AssessmentPolicy } from '@lms/shared/assessment-policy';

import type { RecordedAssessmentAnswer } from '../../shared/api/types.js';

export type Game = { lives: number; combo: number; over: boolean };

/** Lives and combo of the game, read from the checked answers in the order of the questions; null outside the game. */
export function gameState(policy: AssessmentPolicy | null | undefined, questions: readonly { id: string }[], recorded: Record<string, RecordedAssessmentAnswer>): Game | null {
  if (!isGame(policy)) return null;
  const marks = questions.map((question) => recorded[question.id]?.isCorrect).filter((mark) => mark !== undefined);
  const lives = Math.max(0, GAME_LIVES - marks.filter((right) => !right).length);
  const lastMiss = marks.lastIndexOf(false);
  return { lives, combo: marks.length - 1 - lastMiss, over: lives === 0 };
}

/** May the test be handed in: every question answered (and checked, where answers lock), or the game is lost. */
export function readyToSubmit(game: Game | null, locked: boolean, questions: readonly { id: string }[], recorded: Record<string, RecordedAssessmentAnswer>, answered: number) {
  if (game?.over) return true;
  // Where answers lock, a checked question is done even without an answer: its time may have run out.
  return locked ? questions.every((question) => recorded[question.id]) : answered === questions.length;
}

/** What is sent: everything, or only the checked answers of a lost game. */
export function handedIn<T extends { id: string }>(game: Game | null, questions: T[], recorded: Record<string, RecordedAssessmentAnswer>): T[] {
  return game?.over ? questions.filter((question) => recorded[question.id]) : questions;
}

/** The answers of a resumed attempt, with their verdicts when the game keeps them. */
export function restoredRecords(answers: RecordedAssessmentAnswer['answer'][], marks: Record<string, boolean> = {}): Record<string, RecordedAssessmentAnswer> {
  return Object.fromEntries(answers.map((answer) => [answer.questionId, { answer, isCorrect: marks[answer.questionId] }]));
}

/** «Check» stands where the answer locks and is not checked yet; a lost game asks for no more checks. */
export const needsCheck = (locked: boolean, game: Game | null, record: RecordedAssessmentAnswer | undefined) => locked && !game?.over && !record;

export const showsSubmit = (game: Game | null, allQuestions: boolean, index: number, total: number) => Boolean(game?.over) || allQuestions || index === total - 1;
