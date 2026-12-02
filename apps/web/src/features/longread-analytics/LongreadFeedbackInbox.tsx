import type { LongreadLanguage } from '@lms/shared/longread-translations';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getLongreadFeedback, replyToLongreadFeedback, type LongreadAnalytics, type LongreadFeedbackItem } from '../../shared/api/longreads.js';
import { Button, PageState, Pagination } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

export function LongreadFeedbackInbox({ id, place, language, data }: { id: string; place: string; language?: LongreadLanguage; data: LongreadAnalytics }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const error = t('longreadEngagement.loadError');
  const { state } = useAsyncData((signal) => getLongreadFeedback(id, place, page, language, signal), [id, place, page, language], { unauthenticated: error, error });
  const title = t('longreadEngagement.inbox');
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === '#feedback') section.current?.scrollIntoView({ block: 'start' });
  }, []);
  return <section ref={section} id="feedback" aria-label={title}>
    <h2>{title}</h2>
    {state.status === 'loading' ? <PageState variant="loading" message={t('longreadAnalytics.loading')} />
      : state.status !== 'loaded' ? <PageState variant="error" message={error} />
        : <>
          {state.data.items.length === 0 && <p>{t('longreadEngagement.noFeedback')}</p>}
          {state.data.items.map((row) => <FeedbackItem key={row.id} id={id} row={row}
            chapter={data.chapters.find(({ anchor }) => anchor === row.chapter)?.title ?? row.chapter}
            place={row.place === 'standalone' ? t('longreadAnalytics.standalone') : data.places.find(({ key }) => key === row.place)?.title ?? ''} />)}
          <Pagination page={page} pageSize={state.data.perPage} total={state.data.total} onPage={setPage} label={title}
            prevLabel={t('admin.assessmentBuilder.list.previous')} nextLabel={t('admin.assessmentBuilder.list.next')} />
        </>}
  </section>;
}

function FeedbackItem({ id, row, chapter, place }: { id: string; row: LongreadFeedbackItem; chapter: string; place: string }) {
  const { t } = useTranslation();
  const inputId = useId();
  const [reply, setReply] = useState(row.reply);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !draft.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      await replyToLongreadFeedback(id, row.id, draft.trim());
      setReply(draft.trim());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <article style={{ borderBlockEnd: '1px solid var(--color-border)', paddingBlock: 12, overflowWrap: 'anywhere' }}>
    <h3>{chapter}</h3>
    <p>{[row.user.lastName, row.user.firstName, place, t(`longreadEngagement.${row.rating}`)].filter(Boolean).join(' · ')}</p>
    {row.question && <p><strong>{t('longreadEngagement.question')}</strong><br />{row.question}</p>}
    {reply ? <p role="status"><strong>{t('longreadEngagement.reply')}</strong><br />{reply}</p>
      : row.question && <form onSubmit={(event) => void submit(event)}>
        <label htmlFor={inputId}>{t('longreadEngagement.reply')}</label>
        <textarea id={inputId} value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={500} disabled={busy} style={{ display: 'block', inlineSize: 'min(100%, 32rem)' }} />
        <Button type="submit" disabled={busy || !draft.trim()} style={{ marginBlockStart: 8 }}>{t('longreadEngagement.sendReply')}</Button>
        {failed && <p role="alert">{t('longreadEngagement.saveError')}</p>}
      </form>}
  </article>;
}
