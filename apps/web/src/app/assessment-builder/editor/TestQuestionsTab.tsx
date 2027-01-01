import { useTranslation } from 'react-i18next';
import { AssessmentEditorQuestions } from '../AssessmentEditorQuestions.js';
import { AssessmentQuestionBank } from '../AssessmentQuestionBank.js';
import type { TestEditorModel } from './useTestEditor.js';

export function TestQuestionsTab({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { initial, dirty } = m;
  return <>
    <AssessmentEditorQuestions openRequest={m.openQuestion} survey={m.survey} onOpenScreens={() => m.setTab('screens')} questions={m.questions} onChange={m.setQuestions} onPreview={m.startPreview} onEditBank={m.setBankEntryId}
      onOpenBank={initial ? () => m.setBankOpen((value) => !value) : undefined}
      onDetachBank={dirty || m.busy ? undefined : m.detachBank} />
    {m.bankError && <p role="alert">{t('questionBank.error')}</p>}
    {initial && <AssessmentQuestionBank assessmentId={initial.assessment.id} disabled={dirty} open={m.bankOpen || Boolean(m.bankEntryId)} onOpenChange={m.setBankOpen}
      selectedId={m.bankEntryId} changed={() => window.location.reload()} />}
  </>;
}
