import type { AssessmentPolicy } from '@lms/shared/assessment-policy';
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../shared/adminPage.js';

function localDateTime(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** PR 629: a checkbox with a one-line explanation under it; the hint is read together with the box, the label name stays as it was. */
export function CheckField({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  const hintId = useId();
  return <div className="assessment-check">
    <label className="admin-checkbox-field">{cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, { 'aria-describedby': hintId })}{label}</label>
    <small id={hintId} className="assessment-check__hint">{hint}</small>
  </div>;
}

/** When the test is open and how long to wait between attempts. */
function WindowFields({ policy, onChange }: { policy: AssessmentPolicy; onChange: (policy: AssessmentPolicy) => void }) {
  const { t } = useTranslation();
  const label = (key: string) => t(`assessments.policy.${key}`);
  return <>
    {(['opensAt', 'closesAt'] as const).map((field) => <FormField key={field} id={field} label={label(field)}>
      <input id={field} type="datetime-local" value={localDateTime(policy[field])} onChange={(event) => {
        const date = new Date(event.target.value);
        onChange({ ...policy, [field]: Number.isFinite(date.getTime()) ? date.toISOString() : null });
      }} />
    </FormField>)}
    <FormField id="cooldownHours" label={label('cooldownHours')}>
      <input id="cooldownHours" type="number" min={0} max={2147483647} value={policy.cooldownHours ?? ''}
        onChange={(event) => onChange({ ...policy, cooldownHours: event.target.value === '' ? undefined : event.target.valueAsNumber })} />
    </FormField>
  </>;
}

/** Stage 28.11: the seconds for each question; with them the questions come one at a time. */
function QuestionTimeField({ policy, onChange }: { policy: AssessmentPolicy; onChange: (policy: AssessmentPolicy) => void }) {
  const { t } = useTranslation();
  return <FormField id="questionSeconds" label={t('assessments.policy.questionSeconds')} hint={t('assessments.policy.questionSecondsHint')}>
    <input id="questionSeconds" type="number" min={5} max={3600} value={policy.questionSeconds ?? ''}
      onChange={(event) => onChange({ ...policy, ...(event.target.value === '' ? { questionSeconds: undefined }
        : { questionSeconds: event.target.valueAsNumber, oneQuestion: true }) })} />
  </FormField>;
}

/** PR 624: `run` is how the test is taken (window, pause, attempts, order of questions); `extra` is what is shown after the answers. */
export function AssessmentPolicyFields({ policy, onChange, legacyReveal, group }: {
  policy: AssessmentPolicy;
  onChange: (policy: AssessmentPolicy) => void;
  legacyReveal: boolean;
  group: 'run' | 'extra';
}) {
  const { t } = useTranslation();
  const label = (key: string) => t(`assessments.policy.${key}`);
  const checkbox = (field: 'showFeedback' | 'oneQuestion' | 'preventBacktracking' | 'gameMode' | 'retakeMistakesOnly' | 'trackPageLeaves') =>
    <CheckField key={field} label={label(field)} hint={label(`${field}Hint`)}>
      <input type="checkbox" checked={policy[field] ?? (field === 'oneQuestion')}
        disabled={field === 'oneQuestion' && Boolean(policy.preventBacktracking || policy.questionSeconds || policy.incorrectAnswer === 'immediate')}
        onChange={(event) => onChange({ ...policy, [field]: event.target.checked,
          ...((field === 'preventBacktracking' && event.target.checked) ? { oneQuestion: true } : {}),
          ...((field === 'gameMode' && event.target.checked) ? { oneQuestion: true, incorrectAnswer: 'immediate' as const } : {}) })} />
    </CheckField>;
  return group === 'run' ? <>
    <WindowFields policy={policy} onChange={onChange} />
    <FormField id="attemptPolicy" label={label('attemptPolicy')}>
      <select id="attemptPolicy" value={policy.attemptPolicy ?? ''} onChange={(event) =>
        onChange({ ...policy, attemptPolicy: (event.target.value || undefined) as AssessmentPolicy['attemptPolicy'] })}>
        {['', 'best', 'latest', 'average'].map((value) => <option key={value} value={value}>{label(value || 'legacy')}</option>)}
      </select>
    </FormField>
    <FormField id="incorrectAnswer" label={label('incorrectAnswer')} hint={label('immediateHint')}>
      <select id="incorrectAnswer" value={policy.incorrectAnswer ?? 'never'}
        onChange={(event) => onChange({ ...policy, incorrectAnswer: event.target.value as AssessmentPolicy['incorrectAnswer'],
          ...(event.target.value === 'immediate' ? { oneQuestion: true } : { gameMode: undefined }) })}>
        {['never', 'immediate', 'review'].map((value) => <option key={value} value={value}>{label(value)}</option>)}
      </select>
    </FormField>
    {checkbox('oneQuestion')}
    {checkbox('preventBacktracking')}
    {checkbox('gameMode')}
    <QuestionTimeField policy={policy} onChange={onChange} />
    {checkbox('retakeMistakesOnly')}
    {checkbox('trackPageLeaves')}
  </> : <>
    <FormField id="answerVisibility" label={label('answerVisibility')} hint={label('lastHint')}>
      <select id="answerVisibility" value={policy.answerVisibility ?? (legacyReveal ? 'submitted' : 'never')}
        onChange={(event) => onChange({ ...policy, answerVisibility: event.target.value as AssessmentPolicy['answerVisibility'] })}>
        {['never', 'submitted', 'last'].map((value) => <option key={value} value={value}>{label(value)}</option>)}
      </select>
    </FormField>
    <FormField id="multipleAnswerScoring" label={label('multipleAnswerScoring')} hint={label('multipleAnswerScoringHint')}>
      <select id="multipleAnswerScoring" value={policy.multipleAnswerScoring ?? 'all_or_nothing'}
        onChange={(event) => onChange({ ...policy, multipleAnswerScoring: event.target.value === 'partial' ? 'partial' : undefined })}>
        <option value="all_or_nothing">{label('scoringAllOrNothing')}</option>
        <option value="partial">{label('scoringPartial')}</option>
      </select>
    </FormField>
    {checkbox('showFeedback')}
  </>;
}
