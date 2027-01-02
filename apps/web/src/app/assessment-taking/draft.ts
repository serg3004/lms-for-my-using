import { useEffect, useRef, useState } from 'react';
import { saveAssessmentDraftAnswer } from '../../shared/api/assessments.js';
import { draftAssessmentAnswerSchema } from '@lms/shared/assessment-question-types';
import { buildAssessmentAnswers, isQuestionAnswered, type QuestionWithOptions, type SelectedAnswers } from './model.js';

function writeStorage(key: string, value: SelectedAnswers) {
  try {
    if (Object.keys(value).length) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Autosave can operate without browser storage.
  }
}

export function readAssessmentDraft(attemptId: string): SelectedAnswers {
  try {
    return JSON.parse(localStorage.getItem(`assessment-draft:${attemptId}`) ?? '{}') as SelectedAnswers;
  } catch {
    return {};
  }
}

type DraftOptions = {
  assessmentId: string; attemptId: string | undefined; token: string | undefined;
  questions: QuestionWithOptions[]; locked: boolean; paused: boolean;
};

/** What is sent for one unsaved answer: the full answer, a part of it, or "cleared"; null when the server would refuse it. */
function draftAnswer(question: QuestionWithOptions, value: SelectedAnswers[string]) {
  const id = question.id;
  const answer = isQuestionAnswered(question, value) ? buildAssessmentAnswers([question], { [id]: value })[0]!
    : typeof value === 'object' && !Array.isArray(value) ? { questionId: id, response: value }
      : { questionId: id, clear: true as const };
  return !('clear' in answer) && !draftAssessmentAnswerSchema.safeParse(answer).success ? null : answer;
}

/** Sends the unsaved answers one by one; `sent` is told about each stored one. */
async function sendDraft(pending: SelectedAnswers, { assessmentId, attemptId, token, questions }: DraftOptions, sent: (id: string, value: SelectedAnswers[string]) => void) {
  for (const [id, value] of Object.entries(pending)) {
    const question = questions.find((item) => item.id === id);
    if (!question) continue;
    const answer = draftAnswer(question, value);
    if (!answer) continue;
    await saveAssessmentDraftAnswer(assessmentId, attemptId!, answer, token);
    sent(id, value);
  }
}

type SenderState = {
  key: string; saved: { current: SelectedAnswers }; pending: SelectedAnswers; retry: number;
  setPending: (update: (current: SelectedAnswers) => SelectedAnswers) => void; setFailed: (failed: boolean) => void;
};

/** Saves the unsaved answers a moment after the last change, one request at a time. */
function useDraftSender({ assessmentId, attemptId, token, questions, locked, paused }: DraftOptions,
  { key, saved, pending, setPending, setFailed, retry }: SenderState) {
  const busy = useRef(false);
  useEffect(() => {
    if (!attemptId || locked || paused || !Object.keys(pending).length) return;
    // A stored answer leaves the local copy, unless it was changed while it was being sent.
    const sent = (id: string, value: SelectedAnswers[string]) => {
      if (saved.current[id] !== value) return;
      const next = { ...saved.current };
      delete next[id];
      saved.current = next;
      writeStorage(key, next);
    };
    const timer = window.setTimeout(async () => {
      if (busy.current) return;
      busy.current = true;
      let success = false;
      try {
        await sendDraft(pending, { assessmentId, attemptId, token, questions, locked, paused }, sent);
        success = true;
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        busy.current = false;
        if (success) setPending((current) => Object.fromEntries(Object.entries(current)
          .filter(([id, value]) => pending[id] !== value)));
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [assessmentId, attemptId, key, locked, paused, pending, questions, retry, token, saved, setPending, setFailed]);
}

export function useAssessmentDraft(options: DraftOptions) {
  const { attemptId } = options;
  const saved = useRef<SelectedAnswers>({});
  const [pending, setPending] = useState<SelectedAnswers>({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = `assessment-draft:${attemptId}`;

  function replace(next: SelectedAnswers) {
    saved.current = next;
    setPending(next);
    if (attemptId) writeStorage(key, next);
  }

  function restore(id: string) {
    const next = readAssessmentDraft(id);
    saved.current = next;
    setPending(next);
    return next;
  }

  useEffect(() => {
    const retryOnline = () => setRetry((value) => value + 1);
    window.addEventListener('online', retryOnline);
    return () => window.removeEventListener('online', retryOnline);
  }, []);

  useDraftSender(options, { key, saved, pending, setPending, setFailed, retry });

  return {
    restore, failed, retry: () => setRetry((value) => value + 1),
    change(id: string, value: SelectedAnswers[string]) { replace({ ...saved.current, [id]: value }); },
    acknowledge(id: string) {
      const next = { ...saved.current };
      delete next[id];
      replace(next);
    },
    clear() { replace({}); },
  };
}
