import { questionDefinitionSchema } from '@lms/shared/assessment-question-types';
import type { EditorQuestion } from './editorModel.js';

// PR 623: the preview opens in any state of the test. What is not filled in is marked in the preview itself and listed with a link to the field.
export type PreviewProblem = {
  kind: 'title' | 'settings' | 'noQuestions' | 'emptyText' | 'definition' | 'noAnswer' | 'emptyOption';
  tab: 'main' | 'settings' | 'questions';
  questionId?: string;
  number?: number;
};

const emptyOption = (option: EditorQuestion['options'][number]) => !option.imageUrl && !option.material && !option.text?.trim();
const hasText = (question: EditorQuestion) => Boolean(question.text?.trim() || question.imageUrl || question.material);
const definitionBroken = (question: EditorQuestion) => Boolean(question.definition && !questionDefinitionSchema.safeParse(question.definition).success);

export function previewProblems({ title, settingsValid, questions, survey = false, bankSample = false }: {
  title: string;
  settingsValid: boolean;
  questions: EditorQuestion[];
  survey?: boolean;
  bankSample?: boolean;
}): PreviewProblem[] {
  const problems: PreviewProblem[] = [];
  if (!title.trim()) problems.push({ kind: 'title', tab: 'main' });
  else if (!settingsValid) problems.push({ kind: 'settings', tab: 'settings' });
  if (!questions.length && !bankSample) problems.push({ kind: 'noQuestions', tab: 'questions' });
  questions.forEach((question, index) => {
    const base = { tab: 'questions' as const, questionId: question.id, number: index + 1 };
    if (!hasText(question)) problems.push({ ...base, kind: 'emptyText' });
    if (definitionBroken(question)) problems.push({ ...base, kind: 'definition' });
    else if (!question.definition) {
      if (question.options.some(emptyOption)) problems.push({ ...base, kind: 'emptyOption' });
      const correct = question.options.filter((option) => option.isCorrect).length;
      if (!survey && (!correct || (question.type !== 'multiple_choice' && correct !== 1))) problems.push({ ...base, kind: 'noAnswer' });
    }
  });
  return problems;
}

/** The questions the preview can show: a question with a broken answer key is left out, the empty text and options get a visible mark. */
export function previewQuestions(questions: EditorQuestion[], marks: { text: string; option: string }) {
  const shown: EditorQuestion[] = [];
  const position: number[] = [];
  questions.forEach((question) => {
    if (definitionBroken(question)) {
      position.push(-1);
      return;
    }
    position.push(shown.length);
    shown.push({
      ...question,
      text: hasText(question) ? question.text : `<p><em>${marks.text}</em></p>`,
      options: question.options.map((option) => emptyOption(option) ? { ...option, text: marks.option } : option),
    });
  });
  return { shown, position };
}
