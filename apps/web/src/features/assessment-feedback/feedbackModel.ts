import { assessmentFeedbackSchema, type AssessmentFeedback, type FeedbackForm, type FeedbackQuestion } from '@lms/shared/feedback-form';

/** The kinds the author picks from: the two scales are one question type with a different top value. */
export const feedbackKinds = ['stars', 'scale5', 'scale10', 'yes_no', 'choice', 'text'] as const;
export type FeedbackKind = typeof feedbackKinds[number];

export const newId = () => crypto.randomUUID();

export function kindOf(question: FeedbackQuestion): FeedbackKind {
  return question.type === 'scale' ? (question.max === 10 ? 'scale10' : 'scale5') : question.type;
}

export function newQuestion(kind: FeedbackKind, text = '', required = false): FeedbackQuestion {
  const base = { id: newId(), text, required };
  switch (kind) {
    case 'scale5': return { ...base, type: 'scale', max: 5 };
    case 'scale10': return { ...base, type: 'scale', max: 10 };
    case 'choice': return { ...base, type: 'choice', multiple: false, options: [{ id: newId(), text: '' }, { id: newId(), text: '' }] };
    default: return { ...base, type: kind };
  }
}

/** Another kind for the same question: the text and the "required" mark stay, the kind-specific part is rebuilt. */
export function changeKind(question: FeedbackQuestion, kind: FeedbackKind): FeedbackQuestion {
  const next = newQuestion(kind, question.text, question.required);
  return { ...next, id: question.id } as FeedbackQuestion;
}

/** A copy with new ids: applying a template never shares an id with it. */
export function cloneForm(form: FeedbackForm): FeedbackForm {
  return {
    ...form,
    questions: form.questions.map((question) => question.type === 'choice'
      ? { ...question, id: newId(), options: question.options.map((option) => ({ ...option, id: newId() })) }
      : { ...question, id: newId() }),
  };
}

/** The ready-made template, in the language of the viewer. */
export function starterForm(t: (key: string) => string): FeedbackForm {
  return {
    title: t('assessmentFeedback.editor.starterTitle'), thanks: t('assessmentFeedback.editor.starterThanks'), required: false,
    questions: [
      newQuestion('yes_no', t('assessmentFeedback.editor.starterClear')),
      newQuestion('scale5', t('assessmentFeedback.editor.starterDifficulty')),
      newQuestion('text', t('assessmentFeedback.editor.starterImprove')),
    ],
  };
}

export type FeedbackState = AssessmentFeedback;
export const emptyFeedback = (): FeedbackState => ({ enabled: false, title: '', thanks: '', required: false, questions: [] });

/** What the server accepts; `null` when a question has no text, a choice has too few options or an enabled form is empty. */
export function checkedFeedback(state: FeedbackState): FeedbackState | null {
  const parsed = assessmentFeedbackSchema.safeParse(state);
  return parsed.success ? parsed.data : null;
}

export function moved<T>(items: T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= items.length) return items;
  const next = items.slice();
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
