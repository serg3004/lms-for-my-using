import { useTranslation } from 'react-i18next';

import { CheckField } from '../../app/assessment-builder/AssessmentPolicyFields.js';
import { FormField } from '../../shared/adminPage.js';
import { LessonSearch, LessonSelect } from './LessonFields.js';
import { emptyTestRemedial, lessonDays, type TestRemedial } from './remedial.js';
import { useLessons } from './useLessons.js';

type Props = { value: TestRemedial | undefined; topics: string[]; onChange: (value: TestRemedial) => void };

type SettingsProps = Omit<Props, 'topics'> & {
  document: { assessment: { isLongreadExercise?: boolean } } | null; survey: boolean; questions: Array<{ topic?: string | null }>;
};

/** A saved graded test of its own has the card: a survey has no mistakes, a test inside a longread has its lesson around it. */
export function TestRemedialSettings({ document, survey, questions, value, onChange }: SettingsProps) {
  if (!document || survey || document.assessment.isLongreadExercise) return null;
  const topics = [...new Set(questions.flatMap((question) => question.topic?.trim() ? [question.topic.trim()] : []))];
  return <TestRemedialCard value={value} topics={topics} onChange={onChange} />;
}

/** Settings of a test: which lesson a failed attempt assigns, for any mistake or for the topic answered wrong. */
function TestRemedialCard({ value, topics, onChange }: Props) {
  const { t } = useTranslation();
  const lessons = useLessons();
  const remedial = value ?? emptyTestRemedial();
  const chosen = Boolean(remedial.longreadId) || Object.keys(remedial.topics).length > 0;
  const setTopic = (topic: string, id: string | null) => {
    const next = { ...remedial.topics };
    if (id) next[topic] = id; else delete next[topic];
    onChange({ ...remedial, topics: next });
  };
  return <section className="assessment-card assessment-settings__group">
    <h3>{t('remediation.title', 'A lesson after a mistake')}</h3>
    <p className="admin-form__hint">{t('remediation.testHint', 'A failed attempt assigns the chosen longread by itself.')}</p>
    <LessonSearch lessons={lessons} />
    <LessonSelect label={t('remediation.lesson', 'Lesson for a mistake')} emptyLabel={t('remediation.none', 'Do not assign')} value={remedial.longreadId} lessons={lessons} onChange={(longreadId) => onChange({ ...remedial, longreadId })} />
    {topics.map((topic) => <LessonSelect key={topic} label={t('remediation.topic', 'Topic “{{topic}}”', { topic })} emptyLabel={t('remediation.same', 'Same as for any mistake')}
      value={remedial.topics[topic] ?? null} lessons={lessons} onChange={(id) => setTopic(topic, id)} />)}
    {chosen && <>
      <FormField id="remedial-days" label={t('remediation.days', 'Days to read the lesson')}>
        <input id="remedial-days" type="number" min={1} max={365} value={remedial.dueDays} onChange={(event) => onChange({ ...remedial, dueDays: lessonDays(event.target.value) })} />
      </FormField>
      <CheckField label={t('remediation.recheck', 'Test again after the lesson')} hint={t('remediation.testRecheckHint', 'When the lesson is read and the attempts are used up, one more is given.')}>
        <input type="checkbox" checked={remedial.recheck} onChange={(event) => onChange({ ...remedial, recheck: event.target.checked })} />
      </CheckField>
    </>}
  </section>;
}
