import { projectQuestionDefinition, type QuestionResponse } from '@lms/shared/assessment-question-types';

import { apiRequest } from '../../shared/apiClient.js';
import type { AssessmentAttemptResult } from '../../shared/api/types.js';
import { buildAssessmentAnswers, type QuestionWithOptions, type SelectedAnswers } from '../assessment-taking/model.js';
import type { EditorContent, EditorDocument } from './editorModel.js';
import { previewQuestions } from './previewModel.js';

type Grade = { questionId: string; selectedOptionId?: string; selectedOptionIds?: string[]; response?: QuestionResponse; isCorrect: boolean; score: number; reviewPending?: boolean };
type EditorItem = EditorContent['questions'][number];

/** The questions as an employee would get them: shuffled inside, in the editor's order. */
function takenQuestions(content: EditorContent) {
  return content.questions.map((question, order) => ({
    ...question,
    order,
    definition: question.definition ? projectQuestionDefinition(question.definition, (items) => items
      .map((item) => ({ item, sort: Math.random() })).sort((a, b) => a.sort - b.sort).map(({ item }) => item)) : undefined,
    options: question.options.map((option, optionOrder) => ({ ...option, questionId: question.id, order: optionOrder })),
  }));
}

const questionFeedback = (content: EditorContent, question: EditorItem, isCorrect: boolean) =>
  content.settings.policy?.showFeedback ? (isCorrect ? question.correctFeedback : question.incorrectFeedback) : undefined;

const answerKey = (question: EditorItem) =>
  question.definition ? { correctDefinition: question.definition } : { correctOptions: question.options.filter((option) => option.isCorrect) };

function revealsKey({ settings }: EditorContent, isCorrect: boolean) {
  const policy = settings.policy;
  return (policy?.answerVisibility ?? (settings.showCorrectAnswers ? 'submitted' : 'never')) === 'submitted'
    || (policy?.answerVisibility === 'last' && settings.maxAttempts === 1)
    || (!isCorrect && policy?.incorrectAnswer === 'review');
}

type Sitting = {
  assessment: EditorDocument['assessment'];
  content: EditorContent;
  questions: ReturnType<typeof takenQuestions>;
};

/** The server grades the draft of the editor; nothing is stored. */
function gradeDraft({ assessment, content }: Sitting, takingQuestions: QuestionWithOptions[], selected: SelectedAnswers) {
  return apiRequest<Grade[]>(`/assessments/${assessment.id}/editor/preview`, {
    method: 'POST',
    body: JSON.stringify({ content, questionIds: takingQuestions.map((question) => question.id), answers: buildAssessmentAnswers(takingQuestions, selected) }),
  });
}

async function recordPreviewAnswer(sitting: Sitting, question: QuestionWithOptions, selected: SelectedAnswers) {
  const { content } = sitting;
  const answer = buildAssessmentAnswers([question], selected)[0];
  if (content.settings.policy?.incorrectAnswer !== 'immediate') return { answer };
  const [result] = await gradeDraft(sitting, [question], selected);
  if (result.reviewPending) return { answer };
  const source = content.questions.find(({ id }) => id === question.id)!;
  return { answer, isCorrect: result.isCorrect, feedback: questionFeedback(content, source, result.isCorrect),
    ...(!result.isCorrect ? answerKey(source) : {}) };
}

function gradedAnswers({ content, questions }: Sitting, graded: Grade[]): AssessmentAttemptResult['answers'] {
  return graded.flatMap((answer) => {
    const question = questions.find((item) => item.id === answer.questionId);
    if (!question) return [];
    const source = content.questions[question.order];
    return [{
      ...answer, id: question.id,
      selectedOptionId: answer.selectedOptionId ?? null,
      selectedOptionIds: answer.selectedOptionIds ?? null,
      selectedOption: question.options.find((option) => option.id === answer.selectedOptionId) ?? null,
      question, feedback: questionFeedback(content, source, answer.isCorrect),
      ...(revealsKey(content, answer.isCorrect) ? answerKey(source) : {}),
    }];
  });
}

async function submitPreview(sitting: Sitting, takingQuestions: QuestionWithOptions[], selected: SelectedAnswers) {
  const { assessment, content } = sitting;
  const graded = await gradeDraft(sitting, takingQuestions, selected);
  const survey = content.settings.mode === 'survey';
  const maxScore = survey ? 0 : takingQuestions.reduce((sum, question) => sum + question.points, 0);
  const score = graded.reduce((sum, answer) => sum + answer.score, 0);
  const percentage = !survey && maxScore ? Math.round(score / maxScore * 100) : 0;
  return {
    ...(graded.some((answer) => answer.reviewPending) ? { status: 'pending_review' } : {}),
    answers: gradedAnswers(sitting, graded), score, maxScore, percentage, passed: !survey && percentage >= content.settings.passingScore,
    assessment: { ...assessment, ...content.settings },
  };
}

type Options = {
  assessment: EditorDocument['assessment']; source: EditorContent; startIndex: number;
  /** What an unfilled question or option is shown as. */
  marks: { text: string; option: string };
};

/** The test of the editor, ready for the employee's taking screen. */
export function previewSimulation({ assessment, source, startIndex, marks }: Options) {
  // PR 623: the preview never refuses. A question with a broken key is left out and listed under "what is not filled in".
  const { shown, position } = previewQuestions(source.questions, marks);
  const content: EditorContent = { settings: source.settings, questions: shown };
  const questions = takenQuestions(content);
  const sitting: Sitting = { assessment, content, questions };
  const mapped = position[startIndex];
  return {
    assessment: { ...assessment, ...content.settings },
    questions,
    startIndex: Math.max(0, Math.min(mapped !== undefined && mapped >= 0 ? mapped : startIndex, questions.length - 1)),
    recordAnswer: (question: QuestionWithOptions, selected: SelectedAnswers) => recordPreviewAnswer(sitting, question, selected),
    submit: (takingQuestions: QuestionWithOptions[], selected: SelectedAnswers) => submitPreview(sitting, takingQuestions, selected),
  };
}
