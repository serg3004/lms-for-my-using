import { GAME_LIVES, isGame, type AssessmentPolicy } from '@lms/shared/assessment-policy';
import { assessmentAnswerSchema } from '@lms/shared/assessment-question-types';
import { BadRequestException } from '@nestjs/common';

import { gradeAssessmentAnswers } from '../../common/assessment-grading.js';
import { readAssessmentPolicy } from '../../common/assessment-policy.js';

type Questions = Parameters<typeof gradeAssessmentAnswers>[0];
type Answers = Parameters<typeof gradeAssessmentAnswers>[1];

/** Right or wrong for every answer given so far; an answer that waits for a reviewer costs no life. */
export function gameMarks(policy: AssessmentPolicy, questions: Questions, answers: Answers): Record<string, boolean> {
  const answered = new Set(answers.map((answer) => answer.questionId));
  const graded = gradeAssessmentAnswers(questions.filter((question) => answered.has(question.id)), answers, false, policy.multipleAnswerScoring === 'partial');
  return Object.fromEntries(graded.filter((answer) => !answer.reviewPending).map((answer) => [answer.questionId, answer.isCorrect]));
}

const gameOver = (policy: AssessmentPolicy, questions: Questions, answers: Answers) =>
  isGame(policy) && Object.values(gameMarks(policy, questions, answers)).filter((right) => !right).length >= GAME_LIVES;

/** In the game no new answer is taken after the last life is lost. */
export function assertGameGoesOn(policy: AssessmentPolicy, questions: Questions, answers: Answers, repeated: boolean) {
  if (!repeated && gameOver(policy, questions, answers)) throw new BadRequestException('Assessment game is over');
}

/** A lost game is finished with what was answered: the other questions bring nothing but still count in the maximum. */
export function gameQuestions<T extends Questions>(policy: AssessmentPolicy, questions: T, answers: Answers): T {
  if (!gameOver(policy, questions, answers)) return questions;
  const answered = new Set(answers.map((answer) => answer.questionId));
  return questions.filter((question) => answered.has(question.id)) as T;
}

/** A resumed game learns how each given answer turned out, so the lives and the combo come back. */
export function gameResume(policyValue: unknown, questions: unknown, saved: unknown) {
  const policy = readAssessmentPolicy(policyValue);
  if (!isGame(policy) || !Array.isArray(questions)) return {};
  return { marks: gameMarks(policy, questions as Questions, assessmentAnswerSchema.array().parse(saved ?? [])) };
}
