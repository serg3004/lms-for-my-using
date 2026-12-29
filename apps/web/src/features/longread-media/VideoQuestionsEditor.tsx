import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_VIDEO_ANSWERS, MAX_VIDEO_QUESTIONS, type LongreadVideoQuestion } from '@lms/shared/longread-media';

import { btn, text } from '../longread-visual/editorParts.js';

type Question = LongreadVideoQuestion;

/** The questions that stop the video: when, what is asked, the answers and which of them is right. */
export function VideoQuestionsEditor({ questions, currentTime, onChange }: { questions: Question[]; currentTime: () => number; onChange: (questions: Question[]) => void }) {
  const { t } = useTranslation(), id = useId();
  const update = (questionId: string, patch: Partial<Question>) => onChange(questions.map((item) => item.id === questionId ? { ...item, ...patch } : item));
  const add = () => onChange([...questions, {
    id: crypto.randomUUID(), at: Math.floor(currentTime()), question: t('longreadVideoQuestions.newQuestion', { number: questions.length + 1 }), explanation: '',
    options: [1, 2].map((number) => ({ id: crypto.randomUUID(), label: t('longreadVideoQuestions.newAnswer', { number }), correct: number === 1 })),
  }]);
  const time = (item: Question, label: string, value: number, max: number, set: (value: number) => number) => <label>{label}
    <input type="number" min={0} max={max} value={value} style={{ width: '6em', display: 'block' }} onChange={(event) => update(item.id, { at: set(Math.min(max, Math.max(0, Math.floor(Number(event.target.value) || 0)))) })} />
  </label>;

  return <details className="admin-card" style={{ marginBlock: 12 }} open={questions.length > 0}>
    <summary style={{ minHeight: 44 }}>{t('longreadVideoQuestions.title', { count: questions.length })}</summary>
    <p>{t('longreadVideoQuestions.hint')}</p>
    {questions.map((item, index) => <fieldset key={item.id} className="admin-card" style={{ minWidth: 0, marginBlock: 12, padding: 12 }}>
      <legend>{t('longreadVideoQuestions.number', { number: index + 1 })}</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
        {time(item, t('longreadVideoQuestions.minute'), Math.floor(item.at / 60), 1439, (minutes) => minutes * 60 + item.at % 60)}
        {time(item, t('longreadVideoQuestions.second'), item.at % 60, 59, (seconds) => item.at - item.at % 60 + seconds)}
        <button type="button" className={btn} onClick={() => update(item.id, { at: Math.floor(currentTime()) })}>{t('longreadVideoQuestions.fromPlayer')}</button>
      </div>
      {text(t('longreadVideoQuestions.question'), `${id}-q${item.id}`, item.question, 300, (question) => update(item.id, { question }))}
      {item.options.map((option, at) => <div key={option.id} style={{ marginBlock: 8 }}>
        {text(t('longreadVideoQuestions.answer', { number: at + 1 }), `${id}-o${option.id}`, option.label, 200, (label) => update(item.id, { options: item.options.map((other) => other.id === option.id ? { ...other, label } : other) }))}
        <div className="admin-table-actions">
          <label><input type="radio" name={`${id}-r${item.id}`} checked={option.correct} onChange={() => update(item.id, { options: item.options.map((other) => ({ ...other, correct: other.id === option.id })) })} /> {t('longreadVideoQuestions.correct')}</label>
          <button type="button" className={btn} disabled={item.options.length <= 2 || option.correct} onClick={() => update(item.id, { options: item.options.filter((other) => other.id !== option.id) })}>{t('longreadVideoQuestions.removeAnswer')}</button>
        </div>
      </div>)}
      <button type="button" className={btn} disabled={item.options.length >= MAX_VIDEO_ANSWERS} onClick={() => update(item.id, { options: [...item.options, { id: crypto.randomUUID(), label: t('longreadVideoQuestions.newAnswer', { number: item.options.length + 1 }), correct: false }] })}>{t('longreadVideoQuestions.addAnswer')}</button>
      {text(t('longreadVideoQuestions.explanation'), `${id}-e${item.id}`, item.explanation, 600, (explanation) => update(item.id, { explanation }))}
      <button type="button" className={btn} onClick={() => onChange(questions.filter((other) => other.id !== item.id))}>{t('longreadVideoQuestions.remove')}</button>
    </fieldset>)}
    <button type="button" className={btn} disabled={questions.length >= MAX_VIDEO_QUESTIONS} onClick={add}>{t('longreadVideoQuestions.add')}</button>
  </details>;
}
