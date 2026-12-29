import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_SCENARIO_CHOICES, MAX_SCENARIO_STEPS, SCENARIO_OUTCOMES, type LongreadScenario } from '@lms/shared/longread-visual';

import { btn, Image, Row, text, type Props } from '../longread-visual/editorParts.js';
import { moved, newId, parseVisualBlock } from '../longread-visual/model.js';
import { ScenarioView } from './ScenarioView.js';

type Step = LongreadScenario['steps'][number];
type Choice = Step['choices'][number];

export function ScenarioEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const parsed = parseVisualBlock('scenario', content);
  const value = parsed ?? (content as unknown as LongreadScenario);
  const set = (steps: Step[]) => onChange({ ...content, steps });
  const update = (stepId: string, patch: Partial<Step>) => set(value.steps.map((step) => step.id === stepId ? { ...step, ...patch } : step));
  const answer = (step: Step, choiceId: string, patch: Partial<Choice>) => update(step.id, { choices: step.choices.map((choice) => choice.id === choiceId ? { ...choice, ...patch } : choice) });
  // Answers that led to a removed step now end the scenario.
  const remove = (stepId: string) => set(value.steps.filter((step) => step.id !== stepId).map((step) => ({ ...step, choices: step.choices.map((choice) => choice.next === stepId ? { ...choice, next: null } : choice) })));
  const stepName = (step: Step, index: number) => `${t('longreadScenario.step', { number: index + 1 })}: ${step.text.slice(0, 40)}`;

  return <div>
    {text(t('longreadScenario.title'), `${id}-title`, value.title ?? '', 150, (title) => onChange({ ...content, title }))}
    <p>{t('longreadScenario.hint')}</p>
    {value.steps.map((step, index) => <Row key={step.id} index={index} total={value.steps.length} removeDisabled={value.steps.length <= 1} onMove={(delta) => set(moved(value.steps, index, delta))} onRemove={() => remove(step.id)}>
      {text(t('longreadScenario.speaker'), `${id}-s${step.id}`, step.speaker ?? '', 40, (speaker) => update(step.id, { speaker }))}
      <label htmlFor={`${id}-t${step.id}`}>{t('longreadScenario.situation')}</label>
      <textarea id={`${id}-t${step.id}`} rows={3} maxLength={1000} style={{ width: '100%' }} value={step.text} onChange={(event) => update(step.id, { text: event.target.value })} />
      <details>
        <summary style={{ minHeight: 44 }}>{t('longreadScenario.picture')}</summary>
        <Image lessonId={lessonId} fileId={step.fileId} onPick={(fileId) => update(step.id, { fileId })} onRemove={() => update(step.id, { fileId: null })} />
        {step.fileId && text(t('longreadFiles.alt'), `${id}-a${step.id}`, step.alt ?? '', 2000, (alt) => update(step.id, { alt }))}
      </details>
      {(step.choices ?? []).map((choice, at) => <fieldset key={choice.id} className="admin-card" style={{ minWidth: 0, marginBlock: 8, padding: 12 }}>
        <legend>{t('longreadScenario.choice', { number: at + 1 })}</legend>
        {text(t('longreadScenario.label'), `${id}-l${choice.id}`, choice.label, 200, (label) => answer(step, choice.id, { label }))}
        <label htmlFor={`${id}-f${choice.id}`}>{t('longreadScenario.feedback')}</label>
        <textarea id={`${id}-f${choice.id}`} rows={2} maxLength={600} style={{ width: '100%' }} value={choice.feedback ?? ''} onChange={(event) => answer(step, choice.id, { feedback: event.target.value })} />
        <label htmlFor={`${id}-o${choice.id}`}>{t('longreadScenario.outcome')}</label>
        <select id={`${id}-o${choice.id}`} value={choice.outcome} onChange={(event) => answer(step, choice.id, { outcome: event.target.value as Choice['outcome'] })}>{SCENARIO_OUTCOMES.map((item) => <option key={item} value={item}>{t(`longreadScenario.outcomes.${item}`)}</option>)}</select>
        <label htmlFor={`${id}-n${choice.id}`}>{t('longreadScenario.then')}</label>
        <select id={`${id}-n${choice.id}`} value={choice.next ?? ''} style={{ maxWidth: '100%' }} onChange={(event) => answer(step, choice.id, { next: event.target.value || null })}>
          <option value="">{t('longreadScenario.end')}</option>
          {value.steps.map((other, position) => other.id === step.id ? null : <option key={other.id} value={other.id}>{stepName(other, position)}</option>)}
        </select>
        <button type="button" className={btn} onClick={() => update(step.id, { choices: step.choices.filter((item) => item.id !== choice.id) })}>{t('longreadScenario.removeChoice')}</button>
      </fieldset>)}
      <button type="button" className={btn} disabled={(step.choices ?? []).length >= MAX_SCENARIO_CHOICES} onClick={() => update(step.id, { choices: [...step.choices, { id: newId(), label: t('longreadScenario.label') + ` ${step.choices.length + 1}`, feedback: '', outcome: 'neutral', next: null }] })}>{t('longreadScenario.addChoice')}</button>
    </Row>)}
    <button type="button" className={btn} disabled={value.steps.length >= MAX_SCENARIO_STEPS} onClick={() => set([...value.steps, { id: newId(), speaker: '', text: t('longreadScenario.step', { number: value.steps.length + 1 }), fileId: null, alt: '', decorative: false, choices: [] }])}>{t('longreadScenario.addStep')}</button>
    {parsed && <ScenarioView content={parsed} />}
  </div>;
}
