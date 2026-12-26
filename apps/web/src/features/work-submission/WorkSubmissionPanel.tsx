import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { useToast } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

type OwnWork = { id: string; status: 'new' | 'accepted' | 'returned'; fileName: string | null; score: number | null; comment: string | null };

/** The lesson types whose work a person sends for review. */
const WORK_LESSON_TYPES: readonly string[] = ['practical', 'photo', 'workplace_check'];

function WorkState({ work }: { work: OwnWork }) {
  const { t } = useTranslation();
  const title = work.status === 'new' ? t('lessonDetail.work.waiting', 'The work is sent and waits for review.')
    : work.status === 'accepted' ? t('lessonDetail.work.accepted', 'The work is accepted.')
      : t('lessonDetail.work.returned', 'The work is sent back for rework. Send it again.');
  return (
    <div className={`work-state work-state--${work.status}`} role="status">
      <b>{title}</b>
      {work.status === 'accepted' && work.score !== null ? <span>{t('lessonDetail.work.score', 'Score: {{score}}', { score: work.score })}</span> : null}
      {work.comment ? <span>{work.comment}</span> : null}
      {work.fileName ? <a href={`/api/v1/work-submissions/${work.id}/file`} rel="noreferrer" target="_blank">{work.fileName}</a> : null}
    </div>
  );
}

/** Sends the work: the chosen file (with the text, if any), or the text alone. */
function useSendWork(lessonId: string, sent: () => Promise<void>) {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');

  async function send(file: File | null) {
    const form = new FormData();
    form.set('lessonId', lessonId);
    if (text.trim()) form.set('text', text.trim());
    if (file) form.set('file', file);
    setBusy(true);
    try {
      await apiRequest('/work-submissions', { method: 'POST', body: form });
      setText('');
      toast.show(file ? t('lessonDetail.work.fileSent', 'The file is attached and sent for review') : t('lessonDetail.work.textSent', 'The work is sent for review'));
      await sent();
    } catch {
      toast.show(t('lessonDetail.work.failed', 'Unable to send the work. Check the file and try again.'), 'error');
    }
    setBusy(false);
  }

  return { busy, text, setText, send, toast: toast.node };
}

function WorkForm({ work }: { work: ReturnType<typeof useSendWork> }) {
  const { t } = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void work.send(file);
  };
  return (
    <>
      <p>{t('lessonDetail.work.hint', 'Attach a photo or a report to send the work for review')}</p>
      <label className="work-panel__label" htmlFor="work-text">{t('lessonDetail.work.textLabel', 'What has been done (optional)')}</label>
      <textarea className="lr-input" id="work-text" maxLength={4000} onChange={(event) => work.setText(event.target.value)} rows={3} value={work.text} />
      <div className="work-panel__actions">
        <input accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" hidden onChange={choose} ref={picker} type="file" />
        <Button disabled={work.busy} onClick={() => picker.current?.click()} type="button"><LineIcon name="upload" size={16} /> {t('lessonDetail.work.attach', 'Attach a file')}</Button>
        {work.text.trim() ? <Button disabled={work.busy} onClick={() => void work.send(null)} type="button" variant="secondary">{t('lessonDetail.work.sendText', 'Send without a file')}</Button> : null}
      </div>
    </>
  );
}

function Panel({ lessonId }: { lessonId: string }) {
  const { t } = useTranslation();
  const { state, refresh } = useAsyncData<{ item: OwnWork | null }>(
    () => apiRequest<{ item: OwnWork | null }>(`/work-submissions/mine?lessonId=${encodeURIComponent(lessonId)}`),
    [lessonId],
    { unauthenticated: t('lessonDetail.sessionExpired'), error: t('lessonDetail.work.loadError', 'Unable to load your work.') },
  );
  const sending = useSendWork(lessonId, refresh);

  if (state.status === 'loading') return <PageState message={t('lessonDetail.loading')} variant="loading" />;
  if (state.status !== 'loaded') return <p role="alert">{state.message}</p>;
  const item = state.data?.item ?? null;
  return (
    <section aria-label={t('lessonDetail.work.title', 'Practical work')} className="work-panel">
      <h2>{t('lessonDetail.work.title', 'Practical work')}</h2>
      {item ? <WorkState work={item} /> : null}
      {!item || item.status === 'returned' ? <WorkForm work={sending} /> : null}
      {sending.toast}
    </section>
  );
}

/** Stage 28.5: the learner sends the practical work of a lesson and sees what the reviewer decided. */
export function WorkSubmissionPanel({ lesson }: { lesson: { id: string; type: string } }) {
  return WORK_LESSON_TYPES.includes(lesson.type) ? <Panel key={lesson.id} lessonId={lesson.id} /> : null;
}
