import { randomUUID } from 'node:crypto';
import { assessmentMaterialSchema } from '@lms/shared/longread-media';
import type { QuestionDefinition } from '@lms/shared/assessment-question-types';

import {
  ASSESSMENT_DESCRIPTION_VERSION, assessmentDescriptionSchema, assessmentFromDescription, describeAssessment, type AssessmentEditorContent,
} from './assessment-description.js';
import { retitledDraft } from './assessment-description.js';
import { assessmentEditorContentSchema } from './assessments.schemas.js';

const image = assessmentMaterialSchema.parse(JSON.stringify({ kind: 'file', fileId: `${randomUUID()}.png`, caption: 'Схема', alt: 'Схема цеха' }));
const items = ['a', 'b', 'c'].map((id) => ({ id, text: `Item ${id}` }));
const definitions: Record<string, QuestionDefinition> = {
  true_false: { type: 'true_false', correctAnswer: true },
  matching: { type: 'matching', left: items, right: [...items, { id: 'x', text: 'Extra' }], correctPairs: items.map(({ id }) => ({ leftId: id, rightId: id })) },
  ordering: { type: 'ordering', items, correctOrder: ['c', 'a', 'b'] },
  fill_blank: { type: 'fill_blank', blanks: [{ id: 'city', acceptedAnswers: ['Almaty'] }], caseSensitive: false, whitespace: 'trim' },
  short_answer: { type: 'short_answer', acceptedAnswers: ['Coffee'], caseSensitive: false, whitespace: 'trim' },
  image_drop: { type: 'image_drop', background: image, objects: [{ id: 'valve', text: 'Valve' }, { id: 'gauge', text: 'Gauge' }],
    zones: [{ id: 'z1', shape: 'rect', x: 5, y: 5, width: 30, height: 30 }, { id: 'z2', shape: 'ellipse', x: 50, y: 50, width: 30, height: 30 }],
    correctPairs: [{ zoneId: 'z1', objectId: 'valve' }, { zoneId: 'z2', objectId: 'gauge' }] },
  card_sort: { type: 'card_sort', categories: [{ id: 'safe', text: 'Safe' }, { id: 'unsafe', text: 'Unsafe' }], cards: [{ id: 'k1', text: 'Helmet' }, { id: 'k2', text: 'Open flame' }],
    correctPlacements: [{ cardId: 'k1', categoryId: 'safe' }, { cardId: 'k2', categoryId: 'unsafe' }] },
};
const question = (type: string, order: number, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(), type, title: `Question ${order}`, text: '<p>Read the task</p>', imageUrl: null, material: order % 2 ? image : null, points: 3,
  scoringMode: 'proportional', definition: null, options: [], correctFeedback: 'Right', incorrectFeedback: null, ...extra,
});
const option = (isCorrect: boolean, text: string) => ({ id: randomUUID(), text, imageUrl: null, material: null, isCorrect });

function fullContent(): AssessmentEditorContent {
  return assessmentEditorContentSchema.parse({
    settings: { mode: 'graded', title: 'Safety', description: '<p>All types</p>', material: image, presentation: { titleScreen: true }, passingScore: 80, maxAttempts: 3,
      timeLimitMinutes: 20, availableAfterCourseCompletion: false, passMessage: 'Well done', failMessage: null, showCorrectAnswers: true, randomizeOrder: true,
      policy: { attemptPolicy: 'best' } },
    questions: [
      question('single_choice', 0, { options: [option(true, 'Yes'), option(false, 'No')] }),
      question('multiple_choice', 1, { options: [option(true, 'A'), option(true, 'B'), option(false, 'C')] }),
      ...Object.entries(definitions).map(([type, definition], index) => question(type, index + 2, { definition })),
    ],
  });
}

describe('versioned test description (PR 543)', () => {
  it('turns a test into a description and back into the same test, with every question type', () => {
    const content = fullContent();
    expect(new Set(content.questions.map((item) => item.type)).size).toBe(9);
    const description = describeAssessment({ assessment: {}, draft: content, questions: [] });
    expect(description).toMatchObject({ format: 'lms.assessment', version: ASSESSMENT_DESCRIPTION_VERSION, export: { enabled: false, profiles: [] } });
    expect(assessmentFromDescription(JSON.parse(JSON.stringify(description)))).toEqual(content);
  });

  it('keeps identifiers and the order of questions and options stable', () => {
    const content = fullContent();
    const again = assessmentFromDescription(describeAssessment({ assessment: {}, draft: content, questions: [] }));
    expect(again.questions.map((item) => item.id)).toEqual(content.questions.map((item) => item.id));
    expect(again.questions[1]!.options.map((item) => item.id)).toEqual(content.questions[1]!.options.map((item) => item.id));
  });

  it('describes the stored rows when there is no draft, and lets the draft win when there is one', () => {
    const content = fullContent();
    const rows = { assessment: { ...content.settings, id: randomUUID(), slug: 'safety', status: 'published' }, draft: null, questions: content.questions };
    expect(describeAssessment(rows).questions).toEqual(content.questions);
    const draft = { settings: { ...content.settings, title: 'Draft title' }, questions: content.questions.slice(0, 2) };
    const described = describeAssessment({ ...rows, draft });
    expect(described.settings.title).toBe('Draft title');
    expect(described.questions).toHaveLength(2);
  });

  it('rejects another format, another version, a switched-on export and duplicate identifiers', () => {
    const description = describeAssessment({ assessment: {}, draft: fullContent(), questions: [] });
    const clone = () => JSON.parse(JSON.stringify(description)) as { questions: { id: string }[]; [key: string]: unknown };
    expect(assessmentDescriptionSchema.safeParse({ ...clone(), format: 'other' }).success).toBe(false);
    expect(assessmentDescriptionSchema.safeParse({ ...clone(), version: 2 }).success).toBe(false);
    expect(assessmentDescriptionSchema.safeParse({ ...clone(), export: { enabled: true, profiles: [] } }).success).toBe(false);
    expect(assessmentDescriptionSchema.safeParse({ ...clone(), export: { enabled: false, profiles: ['xapi'] } }).success).toBe(false);
    expect(assessmentDescriptionSchema.safeParse({ ...clone(), extra: 1 }).success).toBe(false);
    const duplicated = clone();
    duplicated.questions[1].id = duplicated.questions[0].id;
    expect(assessmentDescriptionSchema.safeParse(duplicated).success).toBe(false);
    expect(() => assessmentFromDescription({ ...clone(), version: 2 })).toThrow();
  });

  it('describes a survey with its mode', () => {
    const content = fullContent();
    const survey = { ...content, settings: { ...content.settings, mode: 'survey' as const }, questions: content.questions.slice(0, 2) };
    expect(describeAssessment({ assessment: {}, draft: survey, questions: [] }).settings.mode).toBe('survey');
  });
});

describe('retitledDraft', () => {
  it('renames the unpublished changes of a test together with the test', () => {
    expect(retitledDraft({ settings: { title: 'Old', mode: 'graded' }, questions: [] }, 'New'))
      .toEqual({ editorDraft: { settings: { title: 'New', mode: 'graded' }, questions: [] } });
  });

  it('leaves a test without a draft, or a change without a title, as it is', () => {
    expect(retitledDraft(null, 'New')).toEqual({});
    expect(retitledDraft({ settings: { title: 'Old' } }, undefined)).toEqual({});
  });
});
