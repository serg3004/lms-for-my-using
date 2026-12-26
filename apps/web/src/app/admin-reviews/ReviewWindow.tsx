import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import type { ReviewRow } from './model.js';
import { ReviewAvatar } from './ReviewCards.js';
import { reviewAbout } from './reviewText.js';

export type ReviewNotice = { tone: 'ok' | 'error'; text: string };
type Props = { row: ReviewRow; onClose: () => void; onDone: (notice: ReviewNotice) => Promise<void>; onError: (notice: ReviewNotice) => void };

/** Sends the decision: a practical work is accepted or returned, a test answer is scored or returned with a comment. */
function useVerdict({ row, onDone, onError }: Omit<Props, 'onClose'>) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const work = row.source === 'work';
  const base = work ? `/work-submissions/${row.id}` : `/assessment-reviews/${row.id}`;

  async function send(path: string, body: Record<string, unknown>, done: string, failed: string) {
    setBusy(true);
    try {
      await apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
      await onDone({ tone: 'ok', text: done });
    } catch {
      onError({ tone: 'error', text: failed });
      setBusy(false);
    }
  }

  const workFailed = t('admin.reviews.workError', 'Unable to save the decision. Try again.');
  return {
    busy,
    accept: (score: number, comment: string) => send(work ? `${base}/accept` : base, { score, comment },
      work ? t('admin.reviews.workAccepted', 'The work is accepted. The learner got a notification.') : t('admin.reviews.saved', 'The score is saved. The learner will see it.'),
      work ? workFailed : t('admin.reviews.saveError', 'Unable to save the score. Check the score and try again.')),
    sendBack: (comment: string) => send(`${base}/return`, { comment },
      work ? t('admin.reviews.workReturned', 'The work is sent back. The learner got a notification.') : t('admin.reviews.returned', 'The answer is sent back. The learner got a notification and can answer again.'),
      work ? workFailed : t('admin.reviews.returnError', 'Unable to send the answer back. Try again.')),
  };
}

function WorkFile({ row }: { row: ReviewRow }) {
  const { t } = useTranslation();
  if (!row.fileName) return null;
  return <a className="rv-file" href={`/api/v1/work-submissions/${row.id}/file`} rel="noreferrer" target="_blank"><LineIcon name="download" size={16} /> {t('admin.reviews.openFile', 'Open the file “{{name}}”', { name: row.fileName })}</a>;
}

/** The window «Проверка работы» (reference `dlg-rvw`): the work, the score, the comment, accept or send back. */
export function ReviewWindow({ row, onClose, onDone, onError }: Props) {
  const { t } = useTranslation();
  const scoreRef = useRef<HTMLInputElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const [needComment, setNeedComment] = useState(false);
  const verdict = useVerdict({ row, onDone, onError });
  const work = row.source === 'work';
  const max = row.maxScore ?? 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verdict.busy) void verdict.accept(Number(scoreRef.current?.value ?? 0), commentRef.current?.value ?? '');
  }

  function sendBack() {
    const comment = commentRef.current?.value.trim() ?? '';
    // A test answer goes back only with a word on what to improve; a practical work may go back without one.
    if (!work && !comment) {
      setNeedComment(true);
      commentRef.current?.focus();
      return;
    }
    void verdict.sendBack(comment);
  }

  const footer = (
    <>
      <Button onClick={onClose} type="button" variant="secondary">{t('admin.reviews.cancel', 'Cancel')}</Button>
      {work || row.canReturn ? <Button disabled={verdict.busy} onClick={sendBack} type="button" variant="secondary">{t('admin.reviews.returnButton', 'Return for rework')}</Button> : null}
      <Button disabled={verdict.busy} form="review-form" type="submit" variant="primary">{work ? t('admin.reviews.accept', 'Accept') : t('admin.reviews.save', 'Save score')}</Button>
    </>
  );
  return (
    <WindowFrame className="as-win rv-win" footer={footer} initialFocusRef={scoreRef} onClose={onClose} open title={work ? t('admin.reviews.workTitle', 'Check the work') : t('admin.reviews.dialogTitle', 'Check the answer')}>
      <form id="review-form" onSubmit={submit}>
        <span className="rv-card__who rv-win__who">
          <ReviewAvatar row={row} />
          <span><b>{row.person}</b><small>{reviewAbout(row, t)}</small></span>
        </span>
        <div className="rv-answer">{row.text || t('admin.reviews.noText', 'The learner wrote nothing.')}<WorkFile row={row} /></div>
        <label className="lr-lbl" htmlFor="review-score">{t('admin.reviews.scoreLabel', 'Score, points (0–{{max}})', { max })}</label>
        <input className="lr-input" defaultValue={work ? 80 : ''} id="review-score" max={max} min={0} ref={scoreRef} required step={1} type="number" />
        <label className="lr-lbl" htmlFor="review-comment">{t('admin.reviews.commentLabel', 'Comment to the learner')}</label>
        <textarea className="lr-input" id="review-comment" maxLength={4000} placeholder={t('admin.reviews.commentPlaceholder', 'What went well and what to improve')} ref={commentRef} rows={3} />
        {needComment ? <p className="rv-note rv-note--error" role="alert">{t('admin.reviews.returnNeedComment', 'To send the answer back, write what to improve in the comment.')}</p> : null}
      </form>
    </WindowFrame>
  );
}
