import { assessmentPresentationSchema, type AssessmentPresentation } from '@lms/shared/assessment-presentation';
import { assessmentPolicySchema, type AssessmentPolicy } from '@lms/shared/assessment-policy';
import { questionDefinitionSchema } from '@lms/shared/assessment-question-types';
import type { TFunction } from 'i18next';
import { remedialSetting, type savedRemedial } from '../../../features/remediation/remedial.js';
import { displayQuestionTitle, type EditorContent, type EditorDocument } from '../editorModel.js';
import { mapAssessmentForm, type emptyAssessmentForm } from '../model.js';

export type Action = 'save' | 'publish' | 'archive' | 'draft';
export type TestFields = {
  form: ReturnType<typeof emptyAssessmentForm>; questions: EditorContent['questions']; policy: AssessmentPolicy;
  material: EditorContent['settings']['material']; presentation: AssessmentPresentation | undefined; remedial: ReturnType<typeof savedRemedial>;
};

const presentationValid = (presentation: AssessmentPresentation | undefined) => assessmentPresentationSchema.optional().safeParse(presentation).success;
const questionName = (t: TFunction, question: EditorContent['questions'][number], index: number) => displayQuestionTitle(question, t('admin.assessmentBuilder.editor.questionNumber', { number: index + 1 }));
/** PR 620: there is no title field; every question gets one from its text, so the saved test and the preview are always valid. */
const titled = (t: TFunction, questions: TestFields['questions']) => questions.map((question, index) => ({ ...question, title: questionName(t, question, index) }));

/** A limit above today's maximum stays allowed only while it is the one the test already has. */
const withinLimit = (value: number | null | undefined, max: number, previous: number | null | undefined) => value == null || value <= max || value === previous;

/** What would be saved now, or nothing while the settings are not valid. */
export function testContent(t: TFunction, fields: TestFields, initial: EditorDocument | null): EditorContent | null {
  const values = mapAssessmentForm(fields.form, initial?.assessment.slug ?? 'assessment');
  const parsedPolicy = assessmentPolicySchema.safeParse(fields.policy);
  const previous = initial?.draft?.settings ?? initial?.assessment;
  if (!values || !parsedPolicy.success || !presentationValid(fields.presentation)) return null;
  if (!withinLimit(values.maxAttempts, 10, previous?.maxAttempts) || !withinLimit(values.timeLimitMinutes, 600, previous?.timeLimitMinutes)) return null;
  const { mode, title, description, passingScore, maxAttempts, timeLimitMinutes, availableAfterCourseCompletion,
    passMessage, failMessage, showCorrectAnswers, randomizeOrder } = values;
  return {
    settings: { mode, title, description, material: fields.material, presentation: fields.presentation, passingScore, maxAttempts, timeLimitMinutes: timeLimitMinutes ?? null,
      availableAfterCourseCompletion, passMessage, failMessage, showCorrectAnswers, randomizeOrder,
      ...(Object.keys(parsedPolicy.data).length ? { policy: parsedPolicy.data } : {}), ...remedialSetting(fields.remedial) },
    questions: titled(t, fields.questions),
  };
}

/** PR 623: the preview is built from the current state even when the test is not filled in; what is missing is listed with a link to the field. */
export function draftContent(t: TFunction, { form, questions, material, presentation }: TestFields): EditorContent {
  const passingScore = Number(form.passingScore);
  return {
    settings: {
      mode: form.mode, title: form.title.trim() || t('admin.assessmentBuilder.editor.previewView.untitled'), description: form.description.trim() || null, material,
      ...(presentationValid(presentation) && presentation ? { presentation } : {}),
      passingScore: Number.isInteger(passingScore) && passingScore >= 0 && passingScore <= 100 ? passingScore : 70,
      maxAttempts: null, timeLimitMinutes: null, availableAfterCourseCompletion: false, passMessage: null, failMessage: null,
      showCorrectAnswers: form.showCorrectAnswers, randomizeOrder: false,
    },
    questions: titled(t, questions),
  };
}

const brokenQuestion = (question: TestFields['questions'][number]) => !Number.isInteger(question.points) || question.points < 1
  || question.options.some((option) => !option.imageUrl && !option.material && !option.text?.trim());

const answerMissing = (question: TestFields['questions'][number]) => {
  const count = question.options.filter((option) => option.isCorrect).length;
  return !question.definition && (!count || (question.type !== 'multiple_choice' && count !== 1));
};

/** What publishing asks for on top of saving: questions with their text and a correct answer. */
function publishErrors(t: TFunction, questions: TestFields['questions'], initial: EditorDocument | null): string[] {
  const errors: string[] = [];
  if (!questions.length && !initial?.assessment.bankSampleSize) errors.push(t('admin.assessmentBuilder.publishNoQuestions'));
  questions.forEach((question, index) => {
    if (!question.text?.trim() && !question.imageUrl && !question.material) errors.push(t('admin.assessmentBuilder.editor.emptyText', { number: index + 1 }));
  });
  questions.forEach((question, index) => {
    if (answerMissing(question)) errors.push(t('admin.assessmentBuilder.editor.missingAnswer', { title: questionName(t, question, index) }));
  });
  return errors;
}

export function saveErrors(t: TFunction, action: Action, content: EditorContent | null, questions: TestFields['questions'], initial: EditorDocument | null): string[] {
  const errors: string[] = [];
  if (!content) errors.push(t('assessments.policy.invalidSettings'));
  if (questions.some(brokenQuestion)) errors.push(t('admin.assessmentBuilder.editor.invalidQuestions'));
  questions.forEach((question, index) => {
    if (question.definition && !questionDefinitionSchema.safeParse(question.definition).success) {
      errors.push(t('admin.assessmentBuilder.editor.invalidDefinition', { title: questionName(t, question, index) }));
    }
  });
  return action === 'publish' ? [...errors, ...publishErrors(t, questions, initial)] : errors;
}
