import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/adminPage.js';
import { RichTextField } from '../../../shared/RichTextField.js';
import type { TestEditorModel } from './useTestEditor.js';

export function TestMainTab({ m }: { m: TestEditorModel }) {
  const { t } = useTranslation();
  const { form, change, modeLocked } = m;
  return <div className="assessment-cards">
    <section className="assessment-card">
      <h3>{m.label('cardGeneral')}</h3>
      {/* PR 540: a test is graded; a survey only collects answers (no points, no verdict, no certificate). */}
      <FormField id="assessment-editor-mode" label={t('admin.assessmentBuilder.survey.mode')} hint={t(`admin.assessmentBuilder.survey.${form.mode}Hint`)}>
        <select id="assessment-editor-mode" value={form.mode} disabled={modeLocked} onChange={(event) => m.changeMode(event.target.value === 'survey' ? 'survey' : 'graded')}>
          <option value="graded">{t('admin.assessmentBuilder.survey.graded')}</option>
          <option value="survey">{t('admin.assessmentBuilder.survey.survey')}</option>
        </select>
        {modeLocked && <small>{t('admin.assessmentBuilder.survey.locked')}</small>}
      </FormField>
      <FormField id="assessment-editor-title" label={t('admin.assessmentBuilder.assessmentTitle')} required>
        <input id="assessment-editor-title" value={form.title} maxLength={200} onChange={(event) => change('title', event.target.value)} />
      </FormField>
      <RichTextField id="assessment-editor-description" label={t('admin.assessmentBuilder.description')}
        value={form.description} maxLength={2000} onChange={(value) => change('description', value)} />
    </section>
    <section className="assessment-card">
      <h3>{m.label('cardParams')}</h3>
      <FormField id="timeLimitMinutes" label={m.label('timeLimit')} hint={m.label('timeHint')}>
        <input id="timeLimitMinutes" type="number" min={1} max={Math.max(600, m.previousLimits?.timeLimitMinutes ?? 0)} value={form.timeLimitMinutes} disabled={m.presentation?.titleScreen === false}
          onChange={(event) => change('timeLimitMinutes', event.target.value)} />
      </FormField>
    </section>
  </div>;
}
