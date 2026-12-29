import type { AssessmentPolicy } from '@lms/shared/assessment-policy';
import type { QuestionDefinition, QuestionScoringMode, QuestionType } from '@lms/shared/assessment-question-types';
import type { AssessmentSummary } from '../../shared/api/types.js';
import type { ValidAssessmentForm } from './model.js';
import type { TestRemedial } from '../../features/remediation/remedial.js';

export type EditorOption = {
  id: string;
  text: string | null;
  imageUrl: string | null;
  material?: string | null;
  isCorrect: boolean;
};

export type EditorQuestion = {
  bankEntryId?: string | null;
  id: string;
  type: QuestionType;
  title: string;
  text: string | null;
  imageUrl: string | null;
  material?: string | null;
  points: number;
  definition: QuestionDefinition | null;
  scoringMode: QuestionScoringMode;
  options: EditorOption[];
  correctFeedback?: string | null;
  incorrectFeedback?: string | null;
  /** Stage 28.11: what the question checks; results are summed up by topic. */
  topic?: string | null;
};

export type EditorSettings = Omit<ValidAssessmentForm, 'slug' | 'status' | 'timeLimitMinutes'> & {
  timeLimitMinutes: number | null;
  material?: string | null;
  policy?: AssessmentPolicy;
  presentation?: NonNullable<AssessmentSummary['presentation']>;
  remedial?: TestRemedial | null;
};

export type EditorContent = { settings: EditorSettings; questions: EditorQuestion[] };
export type EditorDocument = {
  assessment: AssessmentSummary & { randomizeOrder: boolean; remedial?: TestRemedial | null; isLongreadExercise?: boolean };
  questions: EditorQuestion[];
  draft: EditorContent | null;
  hasAttempts?: boolean;
  placements: { id: string; longreadBlockId: string | null; course: { title: string } | null; lesson: { title: string } | null }[];
  assignments: { userId: string; dueAt: string; user: { firstName: string; lastName: string } }[];
};

export function moveEditorItem<T extends { id: string }>(items: T[], id: string, to: number): T[] {
  const from = items.findIndex((item) => item.id === id);
  if (from < 0 || to < 0 || to >= items.length || from === to) return items;
  const updated = [...items];
  const [item] = updated.splice(from, 1);
  updated.splice(to, 0, item);
  return updated;
}

export function newEditorQuestion(): EditorQuestion {
  return {
    id: crypto.randomUUID(), type: 'single_choice', title: '', text: null, imageUrl: null,
    points: 1, definition: null, scoringMode: 'all_or_nothing', options: [],
  };
}

export function copyEditorQuestion(question: EditorQuestion): EditorQuestion {
  return {
    ...question, bankEntryId: undefined, id: crypto.randomUUID(),
    options: question.options.map((option) => ({ ...option, id: crypto.randomUUID() })),
  };
}

const titleLength = 80;

/** The question text is rich text; the title shown in lists and reports is its first words without markup. */
export function questionTitleFromText(text: string | null | undefined): string {
  if (!text) return '';
  const plain = (typeof DOMParser === 'undefined' ? text.replace(/<[^>]*>/g, ' ') : new DOMParser().parseFromString(text, 'text/html').body.textContent ?? '')
    .replace(/\s+/g, ' ').trim();
  return plain.length > titleLength ? `${plain.slice(0, titleLength - 1).trimEnd()}…` : plain;
}

/** PR 620: the author no longer types a title. A title the author set earlier stays; an empty one or one made from the old text follows the text. */
export function retitleQuestion(question: EditorQuestion, text: string | null): string {
  const current = question.title.trim();
  return !current || current === questionTitleFromText(question.text) ? questionTitleFromText(text) : question.title;
}

/** The title that is saved, previewed and shown: the stored one, else the first words of the text, else a numbered fallback. */
export function displayQuestionTitle(question: EditorQuestion, fallback: string): string {
  return question.title.trim() || questionTitleFromText(question.text) || fallback;
}
