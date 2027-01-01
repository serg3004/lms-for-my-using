import { useTranslation } from 'react-i18next';
import { AssessmentPolicyFields, CheckField } from '../../../features/assessment-policy/AssessmentPolicyFields.js';
import { TestRemedialSettings } from '../../../features/remediation/TestRemedialCard.js';
import { FormField } from '../../../shared/adminPage.js';
import { RichTextField } from '../../../shared/RichTextField.js';
import { EditorCoAuthors } from '../EditorCoAuthors.js';
import { EditorCreator } from '../EditorCreator.js';
import type { TestEditorModel } from './useTestEditor.js';

/** Passing score, number of attempts and the words shown after a pass or a fail. */
function MainGroup({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { form, change, survey } = m;
  const numbers = [
    ['passingScore', t('admin.assessmentBuilder.passingScore'), 0, 100],
    ['maxAttempts', t('admin.assessmentBuilder.maxAttempts'), 1, Math.max(10, m.previousLimits?.maxAttempts ?? 0)],
  ] as const;
  const messages = !survey && (m.presentation?.finalScreen ?? 'results') === 'results';
  return <section className="assessment-card assessment-settings__group">
    <h3>{m.label('settingsMain')}</h3>
    {numbers.filter(([field]) => !survey || field !== 'passingScore').map(([field, title, min, max]) => <FormField key={field} id={field} label={title}>
      <input id={field} type="number" min={min} max={max} value={form[field]} onChange={(event) => change(field, event.target.value)} />
    </FormField>)}
    {messages && (['passMessage', 'failMessage'] as const).map((field) => <RichTextField key={field} id={field}
      label={t(`admin.assessmentBuilder.${field}`)} value={form[field]} maxLength={2000} onChange={(value) => change(field, value)} />)}
  </section>;
}

function RunGroup({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { form, survey } = m;
  const switches = survey ? ['randomizeOrder'] as const : ['availableAfterCourseCompletion', 'randomizeOrder'] as const;
  return <section className="assessment-card assessment-settings__group">
    <h3>{m.label('settingsRun')}</h3>
    {!survey && <AssessmentPolicyFields group="run" policy={m.policy} onChange={m.setPolicy} legacyReveal={form.showCorrectAnswers} />}
    {switches.map((field) => {
      const key = field === 'availableAfterCourseCompletion' ? 'availableAfterCompletion' : field;
      return <CheckField key={field} hint={m.label(`${key}Hint`)} label={t(`admin.assessmentBuilder.${key}`)}>
        <input type="checkbox" checked={form[field]} onChange={(event) => m.change(field, event.target.checked)} />
      </CheckField>;
    })}
  </section>;
}

/** PR 624: the settings are three groups; the co-authors and the creator are a block of their own at the end. */
export function TestSettingsTab({ m }: { m: TestEditorModel }) {
  const { initial, survey } = m;
  return <div className="assessment-settings assessment-cards">
    <MainGroup m={m} />
    <RunGroup m={m} />
    {!survey && <section className="assessment-card assessment-settings__group">
      <h3>{m.label('settingsExtra')}</h3>
      <AssessmentPolicyFields group="extra" policy={m.policy} onChange={m.setPolicy} legacyReveal={m.form.showCorrectAnswers} />
    </section>}
    <TestRemedialSettings document={initial} survey={survey} questions={m.questions} value={m.remedial} onChange={m.setRemedial} />{initial && <section className="assessment-card assessment-settings__group">
      <h3>{m.label('settingsPeople')}</h3>
      <EditorCoAuthors assessmentId={initial.assessment.id} />
      <EditorCreator assessmentId={initial.assessment.id} />
    </section>}
  </div>;
}
