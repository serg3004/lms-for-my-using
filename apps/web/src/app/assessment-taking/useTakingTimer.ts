import { useEffect } from 'react';
import { startAssessmentAttempt } from '../../shared/api/assessments.js';
import type { TakingState } from './useTakingState.js';

/** Counts the time down and, when it is over, asks the server what became of the attempt. */
export function useTakingTimer(s: TakingState) {
  const { assessmentId, token, preview, attemptId, secondsLeft, expired, submitState, t, deadline, expiryRetry, setSecondsLeft, setExpired, setTimerError } = s;
  const timeLimit = s.loadState.status === 'loaded' ? s.loadState.data.assessment.timeLimitMinutes : null;
  useEffect(() => {
    if (!deadline) return;
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [deadline, setSecondsLeft]);
  useEffect(() => {
    if (preview || !attemptId || secondsLeft !== 0 || expired || submitState.status === 'done' || submitState.status === 'submitting') return;
    let cancelled = false;
    void startAssessmentAttempt(assessmentId, token, true, attemptId).then((attempt) => {
      if (cancelled) return;
      if (attempt.status === 'pending_review' || (attempt.status === 'completed' && timeLimit && attempt.completedAt
        && Date.parse(attempt.completedAt) - Date.parse(attempt.startedAt) < timeLimit * 60_000)) {
        window.location.assign(`/learn/attempts/${attempt.id}`);
      } else if (attempt.status === 'completed') {
        setExpired(true);
      }
    }).catch(() => {
      if (!cancelled) setTimerError(t('assessments.saveInterrupted'));
    });
    return () => { cancelled = true; };
  }, [assessmentId, attemptId, expiryRetry, expired, preview, secondsLeft, submitState.status, t, timeLimit, token, setExpired, setTimerError]);
}
