import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getCourseRating, rateCourse, type CourseRating } from '../../shared/api/courseFeedback.js';
import { Button } from '../../shared/ui.js';

const SCORES = [1, 2, 3, 4, 5];

/** Stage 28.10: the learner sees the average mark of the course and, once they started it, gives their own. */
export function CourseRatingCard({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const [rating, setRating] = useState<CourseRating | null>(null);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => {
    let alive = true;
    // A page without the answer (offline, an old server) simply has no card.
    getCourseRating(courseId).then((value) => {
      if (!alive || typeof value?.count !== 'number') return;
      setRating(value);
      setScore(value.mine?.score ?? 0);
      setComment(value.mine?.comment ?? '');
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [courseId]);
  if (!rating) return null;

  async function save() {
    setState('saving');
    try {
      setRating(await rateCourse(courseId, { score, comment: comment.trim() }));
      setState('saved');
    } catch {
      setState('error');
    }
  }

  return (
    <div className="ds-card" style={{ padding: 24, display: 'grid', gap: 10 }}>
      <h3 className="lcd-section-title" style={{ margin: 0 }}>{t('feedback.ratingTitle')}</h3>
      <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: 13 }}>
        {rating.count > 0 ? t('feedback.average', { average: rating.average, total: rating.count }) : t('feedback.noRatings')}
      </p>
      {rating.canRate ? <>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', gap: 4 }}>
          <legend style={{ fontSize: 13, marginBottom: 4 }}>{t('feedback.yourScore')}</legend>
          {SCORES.map((value) => (
            <label key={value} style={{ cursor: 'pointer', fontSize: 30, lineHeight: 1, minWidth: 36, textAlign: 'center', color: value <= score ? 'var(--color-warning, #d97706)' : 'var(--color-border)' }}>
              <input aria-label={t('feedback.stars', { value })} checked={score === value} className="rp-sr" name={`rating-${courseId}`} onChange={() => { setScore(value); setState('idle'); }} type="radio" value={value} />
              <span aria-hidden="true">★</span>
            </label>
          ))}
        </fieldset>
        <textarea aria-label={t('feedback.comment')} className="lr-input" maxLength={2000} onChange={(event) => { setComment(event.target.value); setState('idle'); }} placeholder={t('feedback.comment')} rows={3} style={{ resize: 'vertical' }} value={comment} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button disabled={score === 0 || state === 'saving'} onClick={() => void save()} size="sm" type="button" variant="primary">{t('feedback.rate')}</Button>
          {state === 'saved' ? <span role="status" style={{ fontSize: 13 }}>{t('feedback.rated')}</span> : null}
          {state === 'error' ? <span className="admin-form__error" role="alert">{t('feedback.saveError')}</span> : null}
        </div>
      </> : <p style={{ margin: 0, fontSize: 13 }}>{t('feedback.startFirst')}</p>}
    </div>
  );
}
