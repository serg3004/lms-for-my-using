import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { askLessonQuestion, listLessonQuestions, type LessonQuestion } from '../../shared/api/courseFeedback.js';
import { Button } from '../../shared/ui.js';

/** Stage 28.10: the learner's questions about a lesson and the answers to them. */
export function LessonQuestionsCard({ lessonId }: { lessonId: string }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<LessonQuestion[] | null>(null);
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle');
  useEffect(() => {
    let alive = true;
    listLessonQuestions(lessonId).then((value) => { if (alive && Array.isArray(value?.items)) setItems(value.items); }).catch(() => undefined);
    return () => { alive = false; };
  }, [lessonId]);
  if (!items) return null;

  async function send() {
    setState('sending');
    try {
      const created = await askLessonQuestion(lessonId, text.trim());
      setItems((list) => [...(list ?? []), created]);
      setText('');
      setState('idle');
    } catch {
      setState('error');
    }
  }

  return (
    <section aria-labelledby="lesson-questions" style={{ display: 'grid', gap: 10, marginTop: 24, borderTop: '1px solid var(--color-border)', paddingTop: 18 }}>
      <h2 id="lesson-questions" style={{ margin: 0, fontSize: 16 }}>{t('feedback.questionsTitle')}</h2>
      {items.map((item) => (
        <div key={item.id} style={{ border: '1px solid var(--color-border)', borderRadius: 12, padding: 12, display: 'grid', gap: 6, overflowWrap: 'anywhere' }}>
          <p style={{ margin: 0, fontWeight: 700, whiteSpace: 'pre-line' }}>{item.question}</p>
          <p style={{ margin: 0, whiteSpace: 'pre-line', color: item.answer ? undefined : 'var(--color-text-muted)' }}>{item.answer ?? t('feedback.waiting')}</p>
        </div>
      ))}
      <textarea aria-label={t('feedback.ask')} className="lr-input" maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder={t('feedback.askPlaceholder')} rows={3} style={{ resize: 'vertical' }} value={text} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Button disabled={!text.trim() || state === 'sending'} onClick={() => void send()} size="sm" type="button" variant="primary">{t('feedback.ask')}</Button>
        {state === 'error' ? <span className="admin-form__error" role="alert">{t('feedback.saveError')}</span> : null}
      </div>
    </section>
  );
}
