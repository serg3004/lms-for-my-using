import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { answerLessonQuestion, getCourseFeedback, type CourseFeedback } from '../../shared/api/courseFeedback.js';
import { formatShortDate } from '../../shared/formatDate.js';
import { Button, Card } from '../../shared/ui.js';

const quiet = { margin: 0, fontSize: 13, color: 'var(--color-text-muted)' } as const;
const box = { border: '1px solid var(--color-border)', borderRadius: 12, padding: 12, display: 'grid', gap: 6, overflowWrap: 'anywhere' } as const;

function RatingList({ ratings }: { ratings: CourseFeedback['ratings'] }) {
  const { t, i18n } = useTranslation();
  if (ratings.length === 0) return null;
  return (
    <div style={{ display: 'grid', gap: 8, marginTop: 10, maxHeight: 260, overflowY: 'auto' }}>
      {ratings.map((item) => (
        <div key={item.id} style={box}>
          <p style={{ margin: 0 }}><b>{item.name}</b> <span aria-label={t('feedback.stars', { value: item.score })} style={{ color: 'var(--color-warning, #d97706)' }}>{'★'.repeat(item.score)}</span></p>
          {item.comment ? <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{item.comment}</p> : null}
          <p style={quiet}>{formatShortDate(item.updatedAt, i18n.language)}</p>
        </div>
      ))}
    </div>
  );
}

/** Stage 28.10: for the author of a course: what learners ask about its lessons and how they rate it. */
export function CourseFeedbackPanel({ courseId }: { courseId: string | undefined }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<CourseFeedback | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (courseId) getCourseFeedback(courseId).then((value) => { if (alive && Array.isArray(value?.questions)) setData(value); }).catch(() => undefined);
    return () => { alive = false; };
  }, [courseId]);
  if (!data) return null;

  async function answer(id: string) {
    const text = (drafts[id] ?? '').trim();
    if (!text) return;
    setBusy(id);
    setFailed(false);
    try {
      await answerLessonQuestion(id, text);
      setData((current) => current && { ...current, questions: current.questions.map((item) => (item.id === id ? { ...item, answer: text, answeredAt: new Date().toISOString() } : item)) });
      setDrafts((current) => ({ ...current, [id]: '' }));
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  const date = (value: string) => formatShortDate(value, i18n.language);
  return (
    <Card style={{ marginBottom: 20 }}>
      <div className="ds-card__title">{t('feedback.panelTitle')}</div>
      <p style={quiet}>{data.count > 0 ? t('feedback.average', { average: data.average, total: data.count }) : t('feedback.noRatings')}</p>
      <RatingList ratings={data.ratings} />
      <h3 style={{ fontSize: 15, margin: '18px 0 8px' }}>{t('feedback.learnerQuestions')}</h3>
      {data.questions.length === 0 ? <p style={quiet}>{t('feedback.noQuestions')}</p> : (
        <div style={{ display: 'grid', gap: 10 }}>
          {data.questions.map((item) => (
            <div key={item.id} style={box}>
              <p style={quiet}>{item.name} · {item.lesson} · {date(item.createdAt)}</p>
              <p style={{ margin: 0, fontWeight: 700, whiteSpace: 'pre-line' }}>{item.question}</p>
              {item.answer ? <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{item.answer}</p> : <>
                <textarea aria-label={t('feedback.answer')} className="lr-input" maxLength={4000} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value }))} placeholder={t('feedback.answer')} rows={2} style={{ resize: 'vertical' }} value={drafts[item.id] ?? ''} />
                <div><Button disabled={busy !== null || !(drafts[item.id] ?? '').trim()} onClick={() => void answer(item.id)} size="sm" type="button" variant="primary">{t('feedback.reply')}</Button></div>
              </>}
            </div>
          ))}
        </div>
      )}
      {failed ? <p className="admin-form__error" role="alert">{t('feedback.saveError')}</p> : null}
    </Card>
  );
}
