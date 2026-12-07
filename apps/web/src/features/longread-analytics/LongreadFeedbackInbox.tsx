import type { LongreadLanguage } from '@lms/shared/longread-translations';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getLongreadFeedback, replyToLongreadFeedback, type LongreadAnalytics, type LongreadFeedbackItem } from '../../shared/api/longreads.js';
import { Badge, Button, PageState, Pagination } from '../../shared/ui.js';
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
    <h3>{title}</h3>
    {state.status === 'loading' ? <PageState variant="loading" message={t('longreadAnalytics.loading')} />
      : state.status !== 'loaded' ? <PageState variant="error" message={error} />
        : <>
          {state.data.items.length === 0 && <p className="lr-hint">{t('longreadEngagement.noFeedback')}</p>}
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
  const who = [row.user.lastName, row.user.firstName].filter(Boolean).join(' ');
  return <article className="lr-fb">
    <div className="lr-fb-row">
      <b>{who}</b>
      <Badge variant={row.rating === 'useful' ? 'success' : 'warning'} style={row.rating === 'useful' ? undefined : { color: 'var(--color-warning-text)' }}>{t(`longreadEngagement.${row.rating}`)}</Badge>
      <span className="lr-hint" style={{ margin: 0 }}>{[chapter, place].filter(Boolean).join(' · ')}</span>
    </div>
    {row.question && <div>{row.question}</div>}
    {reply ? <p className="lr-note lr-note--ok" role="status"><b>{t('longreadEngagement.reply')}:</b> {reply}</p>
      : row.question && <form className="lr-fb-row" onSubmit={(event) => void submit(event)}>
        <input id={inputId} type="text" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={500} disabled={busy} placeholder={t('longreadEngagement.reply')} aria-label={t('longreadEngagement.reply')} />
        <Button type="submit" size="sm" disabled={busy || !draft.trim()}>{t('longreadEngagement.sendReply')}</Button>
        {failed && <p role="alert" style={{ flexBasis: '100%', margin: 0 }}>{t('longreadEngagement.saveError')}</p>}
      </form>}
  </article>;
}
