import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FeedbackAnswerValue, FeedbackAnswers, FeedbackForm, FeedbackQuestion } from '@lms/shared/feedback-form';

import { apiRequest } from '../../shared/apiClient.js';

type Offer = { enabled: false } | { enabled: true; submitted: boolean; form: FeedbackForm };
const touch = { minHeight: 44, minWidth: 44 } as const;

/** The value of a rating row: the buttons 1..max, the chosen one marked. */
function Rating({ question, value, max, onChange }: { question: FeedbackQuestion; value?: FeedbackAnswerValue; max: number; onChange: (value: number) => void }) {
  const { t } = useTranslation();
  return <div role="group" aria-label={question.text} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
    {Array.from({ length: max }, (_, index) => index + 1).map((number) => {
      const on = typeof value === 'number' && number <= value;
      return <button key={number} type="button" className="learner-btn learner-btn--secondary" style={touch} aria-pressed={value === number}
        aria-label={question.type === 'stars' ? t('assessmentFeedback.learner.star', { value: number }) : t('assessmentFeedback.learner.scaleValue', { value: number, max })}
        onClick={() => onChange(number)}>{question.type === 'stars' ? (on ? '★' : '☆') : number}</button>;
    })}
  </div>;
}

/**
 * PR 544: the short form about the test, shown after the result. It never changes the score; the employee may skip it
 * unless the author made it required, and sends it once.
 */
export function AttemptFeedback({ attemptId }: { attemptId: string }) {
  const { t } = useTranslation();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [answers, setAnswers] = useState<FeedbackAnswers>({});
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'skipped'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void apiRequest<Offer>(`/attempts/${attemptId}/feedback`).then((value) => {
      if (active && value && typeof value === 'object' && 'enabled' in value) setOffer(value);
    }, () => undefined);
    return () => { active = false; };
  }, [attemptId]);

  if (!offer?.enabled || offer.submitted || state === 'skipped') return null;
  const { form } = offer;
  if (state === 'sent') return <p role="status" data-testid="attempt-feedback-sent">{form.thanks || t('assessmentFeedback.learner.thanks')}</p>;

  const set = (id: string, value: FeedbackAnswerValue | undefined) => {
    const empty = value === undefined || value === '' || (Array.isArray(value) && !value.length);
    setAnswers(Object.fromEntries([...Object.entries(answers).filter(([key]) => key !== id), ...(empty ? [] : [[id, value as FeedbackAnswerValue] as const])]));
    setError('');
  };
  async function send() {
    if (form.questions.some((question) => question.required && answers[question.id] === undefined)) { setError(t('assessmentFeedback.learner.needRequired')); return; }
    setState('busy');
    try {
      await apiRequest(`/attempts/${attemptId}/feedback`, { method: 'POST', body: JSON.stringify({ answers }) });
      setState('sent');
    } catch {
      setState('idle');
      setError(t('assessmentFeedback.learner.error'));
    }
  }

  return <section className="learner-quiz__breakdown" style={{ display: 'grid', gap: 12, minWidth: 0 }} aria-labelledby={`${attemptId}-feedback`} data-testid="attempt-feedback">
    <h2 id={`${attemptId}-feedback`} style={{ margin: 0 }}>{form.title || t('assessmentFeedback.learner.title')}</h2>
    <fieldset disabled={state === 'busy'} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 16, minWidth: 0 }}>
      {form.questions.map((question) => {
        const value = answers[question.id];
        return <div key={question.id} role="group" aria-labelledby={`${question.id}-text`} style={{ display: 'grid', gap: 8, minWidth: 0 }}>
          <p id={`${question.id}-text`} style={{ margin: 0, fontWeight: 600 }}>{question.text}{question.required && <span aria-label={t('assessmentFeedback.learner.requiredMark')}> *</span>}</p>
          {question.type === 'stars' && <Rating question={question} value={value} max={5} onChange={(next) => set(question.id, next)} />}
          {question.type === 'scale' && <Rating question={question} value={value} max={question.max} onChange={(next) => set(question.id, next)} />}
          {question.type === 'yes_no' && <div style={{ display: 'flex', gap: 8 }}>
            {([true, false] as const).map((choice) => <button key={String(choice)} type="button" className="learner-btn learner-btn--secondary" style={touch}
              aria-pressed={value === choice} onClick={() => set(question.id, choice)}>{t(choice ? 'assessmentFeedback.learner.yes' : 'assessmentFeedback.learner.no')}</button>)}
          </div>}
          {question.type === 'choice' && question.options.map((option) => {
            const picked = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
            return <label key={option.id} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}>
              <input type={question.multiple ? 'checkbox' : 'radio'} name={question.id} checked={picked.includes(option.id)}
                onChange={(event) => set(question.id, question.multiple
                  ? (event.target.checked ? [...picked, option.id] : picked.filter((id) => id !== option.id))
                  : option.id)} />
              {option.text}
            </label>;
          })}
          {question.type === 'text' && <textarea value={typeof value === 'string' ? value : ''} rows={3} maxLength={2000} aria-labelledby={`${question.id}-text`}
            style={{ width: '100%', boxSizing: 'border-box' }} onChange={(event) => set(question.id, event.target.value)} />}
        </div>;
      })}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <button type="button" className="learner-btn learner-btn--primary" style={touch} disabled={state === 'busy'} onClick={() => void send()}>{t('assessmentFeedback.learner.send')}</button>
      {!form.required && <button type="button" className="learner-btn learner-btn--secondary" style={touch} disabled={state === 'busy'} onClick={() => setState('skipped')}>{t('assessmentFeedback.learner.skip')}</button>}
    </div>
  </section>;
}
