import { questionTypeSchema, surveyQuestionTypes, type QuestionType } from '@lms/shared/assessment-question-types';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StudioQuick } from '../../features/studio/StudioAddPanel.js';

const optionLabels = { single_choice: 'singleChoice', multiple_choice: 'multipleChoice', true_false: 'trueFalse' } as const;

type Props = {
  survey: boolean; addQuestion: (type: QuestionType) => void; addLikert: () => void;
  /** PR 584: shows "+ From the question bank" last in the add list. */
  onOpenBank: (() => void) | undefined;
};

/** PR 620: one "+ New question" button opens the list of types, each with a short hint. */
export function AddQuestionMenu({ survey, addQuestion, addLikert, onOpenBank }: Props) {
  const { t } = useTranslation();
  const addRef = useRef<HTMLDetailsElement>(null);
  const closeAdd = () => { if (addRef.current) addRef.current.open = false; };
  const types = survey ? surveyQuestionTypes : questionTypeSchema.options;
  const typeName = (type: QuestionType) => t(survey && type === 'short_answer' ? 'admin.assessmentBuilder.survey.text' : type in optionLabels ? `admin.assessmentBuilder.${optionLabels[type as keyof typeof optionLabels]}` : `longreadExercises.types.${type}`);
  return (
    <div className="assessment-editor-side">
      <details className="admin-card assessment-editor-add" ref={addRef}>
        <summary className="ds-button ds-button--primary ds-button--md">+ {t('admin.assessmentBuilder.editor.newQuestion')}</summary>
        <ul role="menu" aria-label={t('admin.assessmentBuilder.editor.newQuestion')} className="assessment-editor-add__list">
          {types.map((type) => <li key={type} role="none"><button type="button" role="menuitem" onClick={() => { closeAdd(); addQuestion(type); }}>
            <strong>{typeName(type)}</strong>
            <small>{t(`admin.assessmentBuilder.editor.typeHint.${survey && type === 'short_answer' ? 'survey_text' : type}`)}</small>
          </button></li>)}
          {survey && <li role="none"><button type="button" role="menuitem" onClick={() => { closeAdd(); addLikert(); }}>
            <strong>{t('admin.assessmentBuilder.survey.likertTemplate')}</strong><small>{t('admin.assessmentBuilder.editor.typeHint.likert')}</small>
          </button></li>}
          {onOpenBank && <li role="none"><button type="button" role="menuitem" onClick={() => { closeAdd(); onOpenBank(); }}>
            <strong>{t('questionBank.fromBank')}</strong><small>{t('admin.assessmentBuilder.editor.typeHint.bank')}</small>
          </button></li>}
        </ul>
      </details>
      <div className="studio-add"><StudioQuick items={types.slice(0, 6).map((type) => ({ key: type, label: typeName(type), onClick: () => addQuestion(type) }))} /></div>
    </div>
  );
}
