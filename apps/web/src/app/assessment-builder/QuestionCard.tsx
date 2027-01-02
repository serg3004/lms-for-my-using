import { AssessmentMaterialField } from '../../features/assessment-materials/AssessmentMaterial.js';
import { emptyQuestionDefinition, surveyQuestionDefinition } from '../../features/longread-exercises/question-author-model.js';
import { questionTypeSchema, surveyQuestionTypes, type QuestionType } from '@lms/shared/assessment-question-types';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../shared/adminPage.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { Button } from '../../shared/ui.js';
import { AssessmentDefinitionFields } from './AssessmentTypeEditors.js';
import { copyEditorQuestion, type EditorQuestion } from './editorModel.js';
import { QuestionExtras } from './QuestionExtras.js';
import { QuestionOptions } from './QuestionOptions.js';
import { isEmptyQuestionText, useOutlineTitle } from './QuestionOutline.js';

export const questionAnchor = (id: string) => `assessment-question-${id}`;

type Change = (patch: Partial<EditorQuestion>) => void;

export type QuestionCardProps = {
  question: EditorQuestion; index: number; reorder: ReactNode; questions: EditorQuestion[];
  expanded: boolean; single: boolean | undefined; survey: boolean;
  onChange: (questions: EditorQuestion[]) => void; change: Change; onPreview: (index: number) => void;
  onEditBank: ((id: string) => void) | undefined; onDetachBank: ((id: string) => void) | undefined;
};

function manualReview(question: EditorQuestion) {
  return question.type === 'short_answer' && Boolean((question.definition as { manualReview?: boolean } | null | undefined)?.manualReview);
}

type TitleProps = Pick<QuestionCardProps, 'question' | 'index' | 'reorder' | 'questions' | 'survey'>;

function QuestionTitle({ question, index, reorder, questions, survey }: TitleProps) {
  const { t } = useTranslation();
  const outlineTitle = useOutlineTitle(questions);
  return (
    <div className="admin-header-actions assessment-editor-row__title">
      {reorder}
      <div>
        <h2 className="assessment-editor-row__heading">{question.bankEntryId && <span>↗ {t('questionBank.linked')} </span>}{t('admin.assessmentBuilder.editor.questionNumber', { number: index + 1 })}</h2>
        <small className="assessment-editor-row__meta">{outlineTitle(question)}{!survey && <> · {t('admin.assessmentBuilder.points')} {question.points}</>}
          {!survey && manualReview(question) && <> · {t('admin.assessmentBuilder.editor.marker.manual')}</>}
          {(question.material || question.imageUrl) && <> · {t('admin.assessmentBuilder.editor.marker.material')}</>}</small>
      </div>
    </div>
  );
}

function TypeSelect({ question, survey, change }: Pick<QuestionCardProps, 'question' | 'survey' | 'change'>) {
  const { t } = useTranslation();
  const types = survey ? surveyQuestionTypes : questionTypeSchema.options;
  function changeType(type: QuestionType) {
    const makeDefinition = survey ? surveyQuestionDefinition : emptyQuestionDefinition;
    const definition = makeDefinition(type);
    // PR 539: "one answer" and "several answers" switch without rebuilding the question; one answer keeps the first correct option.
    const options = definition ? [] : type === 'single_choice' ? question.options.map((option, index) => ({ ...option, isCorrect: option.isCorrect && index === question.options.findIndex((item) => item.isCorrect) })) : question.options;
    change({ type, definition, options });
  }
  return (
    <select className="assessment-editor-row__type" id={`${question.id}-type`} aria-label={t('admin.assessmentBuilder.questionType')} value={question.type} onChange={(event) => changeType(questionTypeSchema.parse(event.target.value))}>
      {types.map((type) =>
        <option key={type} value={type}>{t(survey && type === 'short_answer' ? 'admin.assessmentBuilder.survey.text' : `longreadExercises.types.${type}`)}</option>)}
    </select>
  );
}

function CopyDeleteActions({ question, index, questions, onChange, onPreview }: Pick<QuestionCardProps, 'question' | 'index' | 'questions' | 'onChange' | 'onPreview'>) {
  const { t } = useTranslation();
  return (
    <><Button type="button" variant="secondary" size="sm" aria-label={t('admin.assessmentBuilder.editor.copyQuestion')}
      onClick={() => onChange([...questions.slice(0, index + 1), copyEditorQuestion(question), ...questions.slice(index + 1)])}>
      {t('admin.assessmentBuilder.editor.duplicate')}
    </Button>
    <Button type="button" variant="danger" size="sm" aria-label={t('admin.assessmentBuilder.editor.deleteQuestion')}
      onClick={() => onChange(questions.filter((item) => item.id !== question.id))}>
      {t('admin.assessmentBuilder.delete')}
    </Button>
    <details className="assessment-editor-row__menu">
      <summary aria-label={t('admin.assessmentBuilder.editor.moreActions')}>⋮</summary>
      <div role="menu"><Button type="button" variant="secondary" size="sm" onClick={() => onPreview(index)}>{t('admin.assessmentBuilder.editor.fromQuestion')}</Button></div>
    </details></>
  );
}

function QuestionActions(props: QuestionCardProps) {
  const { question, expanded, single, survey, change, onEditBank, onDetachBank } = props;
  const { t } = useTranslation();
  const { bankEntryId } = question;
  return (
    <div className="admin-header-actions assessment-editor-row__actions">
      {!bankEntryId && <TypeSelect change={change} question={question} survey={survey} />}
      {bankEntryId && <Button type="button" variant="secondary" size="sm"
        aria-expanded={expanded} onClick={() => onEditBank?.(bankEntryId)}>
        {t('admin.assessmentBuilder.edit')}
      </Button>}
      {bankEntryId && <Button type="button" variant="secondary" size="sm"
        disabled={!onDetachBank} onClick={() => onDetachBank?.(question.id)}>{t('questionBank.detach')}</Button>}
      {!single && <CopyDeleteActions index={props.index} onChange={props.onChange} onPreview={props.onPreview} question={question} questions={props.questions} />}
    </div>
  );
}

/** PR 621: the picture or video of the question is uploaded as a file; the link stays as a way for a picture that is already online. */
function QuestionMaterial({ question, change }: Pick<QuestionCardProps, 'question' | 'change'>) {
  const { t } = useTranslation();
  return (
    <section className="assessment-editor-material">
      <h3>{t('admin.assessmentBuilder.editor.questionMaterial')}</h3>
      <AssessmentMaterialField value={question.material} open onChange={(material) => change({ material })} />
      <details className="assessment-editor-link">
        <summary>{t('admin.assessmentBuilder.editor.byLink')}</summary>
        <FormField id={`${question.id}-image`} label={t('admin.assessmentBuilder.editor.questionImage')}>
          <input id={`${question.id}-image`} maxLength={2000} value={question.imageUrl ?? ''}
            onChange={(event) => change({ imageUrl: event.target.value || null })} />
        </FormField>
      </details>
    </section>
  );
}

/** The opened question: its text, then the options right under it (PR 620), then the picture, points and feedback. */
function QuestionBody({ question, index, survey, change }: Pick<QuestionCardProps, 'question' | 'index' | 'survey' | 'change'>) {
  const { t } = useTranslation();
  return (
    <>
      <RichTextField id={`${question.id}-text`} label={t('longreadExercises.text')} value={question.text ?? ''}
        maxLength={4000} onChange={(text) => change({ text: text || null })} />
      {isEmptyQuestionText(question) && <p className="assessment-editor-hint" role="note">{t('admin.assessmentBuilder.editor.emptyText', { number: index + 1 })}</p>}
      {/* PR 620: the options come right under the text; the image, points and feedback follow. */}
      <div className="assessment-editor-typed">
        <div className="assessment-editor-typed__editor">
          {question.definition ? (survey ? null : <AssessmentDefinitionFields definition={question.definition}
            onChange={(definition) => change({ definition })} />) : <QuestionOptions change={change} question={question} survey={survey} />}
        </div>
      </div>
      <QuestionMaterial change={change} question={question} />
      {!survey && <QuestionExtras question={question} onChange={change} />}
    </>
  );
}

export function QuestionCard(props: QuestionCardProps) {
  const { question, index, reorder, questions, expanded, single, survey, change } = props;
  const open = single || expanded;
  return (
    <div className="admin-form" id={questionAnchor(question.id)} data-open={open ? 'true' : undefined}>
      <div className="assessment-editor-row">
        <QuestionTitle index={index} question={question} questions={questions} reorder={reorder} survey={survey} />
        <QuestionActions {...props} />
      </div>
      {open && !question.bankEntryId && <QuestionBody change={change} index={index} question={question} survey={survey} />}
    </div>
  );
}
