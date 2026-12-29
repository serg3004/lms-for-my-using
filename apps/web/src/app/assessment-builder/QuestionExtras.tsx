import { scoringModeSchema } from '@lms/shared/assessment-question-types';
import { useTranslation } from 'react-i18next';

import { FormField } from '../../shared/adminPage.js';
import type { EditorQuestion } from './editorModel.js';

const scoringLabels = {
  all_or_nothing: 'allOrNothing',
  proportional: 'partialScoring',
  proportional_with_penalty: 'penaltyScoring',
  per_option: 'perOptionScoring',
} as const;

/** PR 621: rare fields are folded; every one says what it does. */
export function QuestionExtras({ question, onChange }: { question: EditorQuestion; onChange: (patch: Partial<EditorQuestion>) => void }) {
  const { t } = useTranslation();
  return <details className="assessment-editor-more">
    <summary>{t('admin.assessmentBuilder.editor.extras')}</summary>
    <div className="assessment-editor-more__body">
      <FormField id={`${question.id}-points`} label={t('admin.assessmentBuilder.points')} hint={t('admin.assessmentBuilder.editor.hints.points')}>
        <input id={`${question.id}-points`} type="number" min={1} value={question.points || ''}
          onChange={(event) => onChange({ points: Number(event.target.value) })} />
      </FormField>
      <FormField id={`${question.id}-scoring`} label={t('longreadExercises.scoringMode')} hint={t('admin.assessmentBuilder.editor.hints.scoring')}>
        <select id={`${question.id}-scoring`} value={question.scoringMode} onChange={(event) => onChange({ scoringMode: scoringModeSchema.parse(event.target.value) })}>
          {scoringModeSchema.options.map((mode) => <option key={mode} value={mode}>{t(`longreadExercises.${scoringLabels[mode]}`)}</option>)}
        </select>
      </FormField>
      <FormField id={`${question.id}-topic`} label={t('admin.assessmentBuilder.editor.topic')} hint={t('admin.assessmentBuilder.editor.hints.topic')}>
        <input id={`${question.id}-topic`} list="assessment-topics" maxLength={80} value={question.topic ?? ''}
          onChange={(event) => onChange({ topic: event.target.value || null })} />
      </FormField>
      {/* PR 632: the feedback of a question is not edited here any more; the saved texts stay in the data. */}
    </div>
  </details>;
}

/** The topics already used in this test, offered while typing the next one. */
export function TopicList({ questions }: { questions: EditorQuestion[] }) {
  return <datalist id="assessment-topics">
    {[...new Set(questions.map((item) => item.topic).filter(Boolean))].map((topic) => <option key={topic} value={topic!} />)}
  </datalist>;
}
