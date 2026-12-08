import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../shared/apiClient.js';
import { assessmentFormReducer, assessmentToForm, buildPreviewQuestionsWithOptions, describePreviewAnswerSelection, emptyAssessmentForm, getAssessmentBuilderLoadErrorKey, mapAssessmentForm, resolveApiErrorMessage, type AnswerOption, type Question } from './model.js';

describe('assessment builder model', () => {
  it('maps and normalizes a valid form', () => {
    expect(mapAssessmentForm({ ...emptyAssessmentForm(), title: '  Safety Basics  ', description: '  Intro ', maxAttempts: '3' })).toEqual({ mode: 'graded', title: 'Safety Basics', slug: 'safety-basics', description: 'Intro', passingScore: 70, maxAttempts: 3, availableAfterCourseCompletion: true, passMessage: null, failMessage: null, showCorrectAnswers: false, randomizeOrder: false, status: 'draft' });
  });
  it('keeps the survey mode of a form and reads it back from the assessment', () => {
    expect(mapAssessmentForm({ ...emptyAssessmentForm(), title: 'Opinion', mode: 'survey' })).toMatchObject({ mode: 'survey' });
    expect(emptyAssessmentForm().mode).toBe('graded');
    expect(assessmentToForm({ id: 'a', title: 'Opinion', slug: 'opinion', description: null, passingScore: 70, maxAttempts: 1, availableAfterCourseCompletion: false, passMessage: null, failMessage: null, showCorrectAnswers: false, randomizeOrder: false, status: 'draft', mode: 'survey' }).mode).toBe('survey');
  });
  it('trims and normalizes custom pass/fail messages, falling back to null when blank', () => {
    expect(mapAssessmentForm({ ...emptyAssessmentForm(), title: 'Test', passMessage: '  Great job!  ', failMessage: '   ' })).toMatchObject({ passMessage: 'Great job!', failMessage: null });
  });
  it.each([{ title: '' }, { passingScore: '101' }, { passingScore: '1.5' }, { maxAttempts: '0' }])('rejects invalid values: %o', (patch) => {
    expect(mapAssessmentForm({ ...emptyAssessmentForm(), title: 'Test', ...patch })).toBeNull();
  });
  it('initializes edit values and resets reducer state', () => {
    const form = assessmentToForm({ id: 'a', slug: 'a', title: 'A', description: null, passingScore: 80, maxAttempts: null, availableAfterCourseCompletion: false, passMessage: 'Nice work', failMessage: null, showCorrectAnswers: true, randomizeOrder: true, status: 'published' });
    expect(form).toMatchObject({ title: 'A', description: '', passingScore: '80', maxAttempts: '', passMessage: 'Nice work', failMessage: '', showCorrectAnswers: true, randomizeOrder: true, status: 'published' });
    expect(assessmentFormReducer(form, { type: 'reset' })).toEqual(emptyAssessmentForm());
  });
  it('updates one field', () => {
    expect(assessmentFormReducer(emptyAssessmentForm(), { type: 'change', field: 'title', value: 'Quiz' }).title).toBe('Quiz');
  });
});

describe('resolveApiErrorMessage', () => {
  it('extracts the message from an ApiClientError', () => {
    expect(resolveApiErrorMessage(new ApiClientError('Not found', 404), 'fallback')).toBe('Not found');
  });

  it('falls back to the generic message for any other error', () => {
    expect(resolveApiErrorMessage(new Error('network down'), 'fallback')).toBe('fallback');
    expect(resolveApiErrorMessage('not an error', 'fallback')).toBe('fallback');
  });
});

describe('getAssessmentBuilderLoadErrorKey', () => {
  it('maps a 401 to the session-expired key', () => {
    expect(getAssessmentBuilderLoadErrorKey(new ApiClientError('Unauthorized', 401))).toBe('admin.assessmentBuilder.sessionExpired');
  });

  it('maps any other error to the generic load-error key', () => {
    expect(getAssessmentBuilderLoadErrorKey(new ApiClientError('Server error', 500))).toBe('admin.assessmentBuilder.loadError');
    expect(getAssessmentBuilderLoadErrorKey(new Error('network down'))).toBe('admin.assessmentBuilder.loadError');
  });
});

describe('buildPreviewQuestionsWithOptions', () => {
  it('joins questions with their options and fills in the questionId back-reference', () => {
    const questions: Question[] = [{ id: 'q1', organizationId: 'org-1', type: 'single_choice', title: 'Q1', text: null, points: 1, order: 0 }];
    const options: Record<string, AnswerOption[]> = { q1: [{ id: 'o1', text: 'Yes', imageUrl: null, isCorrect: true, order: 0 }] };

    expect(buildPreviewQuestionsWithOptions(questions, options)).toEqual([
      { ...questions[0], options: [{ id: 'o1', text: 'Yes', imageUrl: null, isCorrect: true, order: 0, questionId: 'q1' }] },
    ]);
  });

  it('defaults to an empty options array when a question has no entry', () => {
    const questions: Question[] = [{ id: 'q1', organizationId: 'org-1', type: 'single_choice', title: 'Q1', text: null, points: 1, order: 0 }];

    expect(buildPreviewQuestionsWithOptions(questions, {})[0].options).toEqual([]);
  });
});

describe('describePreviewAnswerSelection', () => {
  const options: AnswerOption[] = [
    { id: 'o1', text: 'Yes', imageUrl: null, isCorrect: true, order: 0 },
    { id: 'o2', text: 'No', imageUrl: null, isCorrect: false, order: 1 },
  ];

  it('resolves a single-choice selection to its option label', () => {
    expect(describePreviewAnswerSelection({ questionId: 'q1', selectedOptionId: 'o1', isCorrect: true, score: 1 }, options)).toBe('Yes');
  });

  it('joins multiple-choice selections with a comma', () => {
    expect(describePreviewAnswerSelection({ questionId: 'q1', selectedOptionIds: ['o1', 'o2'], isCorrect: false, score: 0 }, options)).toBe('Yes, No');
  });

  it('falls back to an em dash when nothing was selected or the option is unknown', () => {
    expect(describePreviewAnswerSelection({ questionId: 'q1', isCorrect: false, score: 0 }, options)).toBe('—');
    expect(describePreviewAnswerSelection({ questionId: 'q1', selectedOptionId: 'missing', isCorrect: false, score: 0 }, options)).toBe('—');
  });
});
