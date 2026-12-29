import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadVideoQuestion } from '@lms/shared/longread-media';

import './video.css';

type Player = RefObject<HTMLMediaElement | null>;

/** Stops the video at the second of every question that has not been answered yet, also when the reader jumps past it. */
export function useVideoQuestions(questions: LongreadVideoQuestion[] | undefined, player: Player) {
  const [active, setActive] = useState<LongreadVideoQuestion | null>(null);
  const answered = useRef(new Set<string>());
  function check(time = player.current?.currentTime ?? 0, ended = false) {
    const due = active ?? [...questions ?? []].sort((a, b) => a.at - b.at).find((item) => !answered.current.has(item.id) && (ended || item.at <= time));
    if (!due) return;
    const node = player.current as (HTMLVideoElement & { webkitExitFullscreen?: () => void }) | null;
    node?.pause();
    // The question is page content, so it cannot be seen while the video fills the screen.
    if (node && document.fullscreenElement === node) void document.exitFullscreen();
    node?.webkitExitFullscreen?.();
    setActive(due);
  }
  function close() {
    if (active) answered.current.add(active.id);
    setActive(null);
    // A question at the very end must not start the video over.
    if (!player.current?.ended) void player.current?.play()?.catch(() => undefined);
  }
  return { card: active ? <VideoQuestionCard key={active.id} item={active} onContinue={close} /> : null, check };
}

function VideoQuestionCard({ item, onContinue }: { item: LongreadVideoQuestion; onContinue: () => void }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [picked]);
  const chosen = item.options.find((option) => option.id === picked);
  return <div className="lr-video-question lr-no-print" ref={card} tabIndex={-1} role="group" aria-label={t('longreadVideoQuestions.question')}>
    <p><strong>{item.question}</strong></p>
    {!chosen ? item.options.map((option) => <button key={option.id} type="button" className="admin-btn admin-btn--secondary" onClick={() => setPicked(option.id)}>{option.label}</button>) : <>
      <p role="status"><strong>{t(chosen.correct ? 'longreadVideoQuestions.right' : 'longreadVideoQuestions.wrong')}</strong>{!chosen.correct && ` ${t('longreadVideoQuestions.answerIs', { answer: item.options.find((option) => option.correct)?.label })}`}</p>
      {item.explanation && <p>{item.explanation}</p>}
      <button type="button" className="admin-btn admin-btn--primary" onClick={onContinue}>{t('longreadVideoQuestions.continue')}</button>
    </>}
  </div>;
}
