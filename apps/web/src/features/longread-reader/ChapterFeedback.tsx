import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getMyLongreadFeedback, saveMyLongreadFeedback, type LongreadFeedback, type ReaderChapterTarget } from '../../shared/api/longreads.js';
import { Button } from '../../shared/ui.js';

export function ChapterFeedback({ lessonId, target }: { lessonId: string; target: ReaderChapterTarget }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('feedback') === '1');
  const { chapter, language, version } = target;
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('feedback') !== '1') return;
    const frame = requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, []);
  return <details ref={details} open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="lr-no-print">
    <summary>{t('longreadEngagement.readerFeedback')}</summary>
    {open && <FeedbackForm lessonId={lessonId} chapter={chapter} language={language} version={version} />}
  </details>;
}

/** What the reader already answered about this chapter, what is being typed and the sending of it. */
function useFeedback({ lessonId, chapter, language, version }: ReaderChapterTarget & { lessonId: string }) {
  const [saved, setSaved] = useState<LongreadFeedback | null>(null);
  const [rating, setRating] = useState<LongreadFeedback['rating']>();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(true);
  const [readFailed, setReadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [savedNow, setSavedNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void getMyLongreadFeedback(lessonId, { chapter, language, version }, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setSaved(result);
      setRating(result?.rating);
    }).catch(() => {
      if (!controller.signal.aborted) setReadFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt, chapter, language, lessonId, version]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!rating || busy) return;
    setBusy(true);
    setSaveFailed(false);
    setSavedNow(false);
    try {
      const result = await saveMyLongreadFeedback(lessonId, { version, chapter, language, rating, ...(!saved?.question && question.trim() ? { question: question.trim() } : {}) });
      setSaved(result);
      setQuestion('');
      setSavedNow(true);
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const retry = () => { setLoading(true); setReadFailed(false); setAttempt((value) => value + 1); };
  const pickRating = (value: LongreadFeedback['rating']) => { setRating(value); setSavedNow(false); };
  const typeQuestion = (value: string) => { setQuestion(value); setSavedNow(false); };
  return { saved, rating, question, loading, readFailed, saveFailed, savedNow, busy, submit, retry, pickRating, typeQuestion };
}

function FeedbackForm(target: ReaderChapterTarget & { lessonId: string }) {
  const { t } = useTranslation();
  const group = useId(), questionId = useId();
  const { saved, rating, question, loading, readFailed, saveFailed, savedNow, busy, submit, retry, pickRating, typeQuestion } = useFeedback(target);

  if (loading) return <p role="status">{t('longreadReader.loading')}</p>;
  if (readFailed) return <div><p role="alert">{t('longreadEngagement.loadError')}</p><Button variant="secondary" onClick={retry}>{t('longread.retry')}</Button></div>;
  return <form onSubmit={(event) => void submit(event)} style={{ marginBlock: 12, overflowWrap: 'anywhere' }}>
    <fieldset disabled={busy} style={{ minInlineSize: 0 }}>
      <legend>{t('longreadEngagement.rating')}</legend>
      {(['useful', 'unclear'] as const).map((value) => <label key={value} style={{ display: 'inline-flex', alignItems: 'center', minBlockSize: 44, marginInlineEnd: 16, gap: 6 }}>
        <input type="radio" name={group} checked={rating === value} onChange={() => pickRating(value)} />{t(`longreadEngagement.${value}`)}
      </label>)}
      {saved?.question ? <p><strong>{t('longreadEngagement.question')}</strong><br />{saved.question}</p>
        : <label htmlFor={questionId} style={{ display: 'block' }}>{t('longreadEngagement.optionalQuestion')}
          <textarea id={questionId} rows={3} maxLength={500} value={question} onChange={(event) => typeQuestion(event.target.value)} style={{ display: 'block', inlineSize: '100%', maxInlineSize: '100%' }} />
        </label>}
      {saved?.reply && <p><strong>{t('longreadEngagement.reply')}</strong><br />{saved.reply}</p>}
      <Button type="submit" disabled={!rating} style={{ marginBlockStart: 8 }}>{t('longreadEngagement.send')}</Button>
    </fieldset>
    {savedNow && <p role="status">{t('longreadEngagement.saved')}</p>}
    {saveFailed && <p role="alert">{t('longreadEngagement.saveError')}</p>}
  </form>;
}
