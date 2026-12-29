import type { AssessmentPolicy } from '@lms/shared/assessment-policy';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';

/** Stage 28.11: the time of the question on screen and leaving the page while a test goes on. */

const post = <T,>(attemptId: string, action: 'question' | 'page-leave', body?: unknown) =>
  apiRequest<T>(`/attempts/${encodeURIComponent(attemptId)}/${action}`, { method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) });

/** Seconds left for the question; null while there is no limit or the server has not told the time yet. */
function useQuestionTimer({ seconds, questionId, attemptId, preview, onTimeout }: {
  seconds?: number; questionId?: string; attemptId?: string; preview: boolean; onTimeout: () => void;
}) {
  const [timer, setTimer] = useState<{ questionId: string; deadline: number; left: number } | null>(null);
  const [retry, setRetry] = useState(0);
  const end = useRef(onTimeout);
  end.current = onTimeout;

  useEffect(() => {
    if (!seconds || !questionId || (!preview && !attemptId)) return undefined;
    let cancelled = false;
    let again: number | undefined;
    const start = (left: number) => { if (!cancelled) setTimer({ questionId, deadline: Date.now() + left * 1000, left }); };
    if (preview) start(seconds);
    else {
      post<{ secondsLeft: number }>(attemptId!, 'question').then((result) => start(result.secondsLeft))
        .catch(() => { again = window.setTimeout(() => setRetry((value) => value + 1), 3000); });
    }
    return () => { cancelled = true; window.clearTimeout(again); };
  }, [seconds, questionId, attemptId, preview, retry]);

  const running = timer && timer.questionId === questionId ? timer : null;
  useEffect(() => {
    if (!running) return undefined;
    const tick = () => {
      const left = Math.max(0, Math.ceil((running.deadline - Date.now()) / 1000));
      setTimer((current) => (current && current.questionId === running.questionId ? { ...current, left } : current));
      if (left === 0) { window.clearInterval(id); end.current(); }
    };
    const id = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(id);
    // The deadline is what a run of this effect stands for; `left` changes every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running?.questionId, running?.deadline]);

  return running ? running.left : null;
}

/** Counts each return to the page. A click into an embedded video is not leaving it. */
function usePageLeaves(attemptId: string | undefined, enabled: boolean) {
  const [leaves, setLeaves] = useState(0);
  useEffect(() => {
    if (!attemptId || !enabled) return undefined;
    let since: number | null = null;
    const gone = () => { since ??= Date.now(); };
    const back = () => {
      if (since === null || document.visibilityState === 'hidden') return;
      const awaySeconds = Math.min(86_400, Math.round((Date.now() - since) / 1000));
      since = null;
      setLeaves((value) => value + 1);
      void post(attemptId, 'page-leave', { awaySeconds }).catch(() => undefined);
    };
    const visibility = () => (document.visibilityState === 'hidden' ? gone() : back());
    const blur = () => window.setTimeout(() => { if (!document.hasFocus() && !(document.activeElement instanceof HTMLIFrameElement)) gone(); }, 0);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', back);
    };
  }, [attemptId, enabled]);
  return leaves;
}

/** What the employee is told: the time of this question, the answers counted from before and that leaving is written down. */
function WatchNotices({ questionLeft, leaves, tracked, carried }: { questionLeft: number | null; leaves: number; tracked: boolean; carried?: number }) {
  const { t } = useTranslation();
  return <>
    {questionLeft !== null && <p role="timer" style={{ margin: '0 0 8px', fontWeight: 700 }}>{t('assessments.watch.questionTime', { count: questionLeft })}</p>}
    {carried ? <p role="status" style={{ margin: '0 0 8px' }}>{t('assessments.watch.carried', { count: carried })}</p> : null}
    {tracked && <p style={{ margin: '0 0 8px', color: 'var(--color-text-muted)', fontSize: 13 }}>
      {t('assessments.watch.tracked')}{leaves > 0 && <> {t('assessments.watch.leaves', { count: leaves })}</>}
    </p>}
  </>;
}

type Watched = { assessment: { mode?: string; policy?: AssessmentPolicy | null }; startedAttempt?: { carriedCount?: number } };

/** The clock and the leave counter of a running test, with what the employee is told about them. */
export function useTestWatch<Question extends { id: string }>({ loadState, submit, started, locked, question, recorded, attemptId, preview, onTimeout }: {
  loadState: { status: string; data?: Watched }; submit: string; started: boolean; locked: boolean;
  question?: Question; recorded: Record<string, unknown>; attemptId?: string; preview: boolean;
  onTimeout: (question: Question) => void;
}) {
  const test = loadState.status === 'loaded' ? loadState.data : undefined;
  const policy = test?.assessment.policy;
  const waiting = locked && started && submit === 'idle' && question && !recorded[question.id] ? question : undefined;
  const questionLeft = useQuestionTimer({ seconds: policy?.questionSeconds, questionId: waiting?.id, attemptId, preview,
    onTimeout: () => { if (waiting) onTimeout(waiting); } });
  const tracked = Boolean(policy?.trackPageLeaves) && test?.assessment.mode !== 'survey';
  const leaves = usePageLeaves(preview ? undefined : attemptId, tracked);
  return <WatchNotices questionLeft={questionLeft} leaves={leaves} tracked={tracked} carried={test?.startedAttempt?.carriedCount} />;
}
