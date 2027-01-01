import { useCallback, useEffect, useRef, useState } from 'react';
import { readFeedbackAnswers } from '@lms/shared/checklist-feedback';
import type { FeedbackDraft } from '../../features/checklist-conduct/ChecklistConductFields.js';
import { useVoiceSettings } from '../../features/checklist-conduct/checklistVoice.js';
import type { ChecklistVoiceNote } from '../../shared/api/checklists.js';
import type { ChecklistSessionSummary } from '../../shared/api/types.js';
import { conductVoiceApi } from '../conductVoiceApi.js';
import type { GeoNotice } from './location.js';

/** The voice notes of the check; they are an extra and never stop the conducting. */
function useConductVoice(instanceId: string) {
  const [notes, setNotes] = useState<ChecklistVoiceNote[]>([]);
  const settings = useVoiceSettings(conductVoiceApi, instanceId);
  const reload = useCallback(async () => {
    try { const list = await conductVoiceApi.list(instanceId); setNotes(Array.isArray(list) ? list : []); } catch { /* an extra: the conduct itself keeps working */ }
  }, [instanceId]);
  useEffect(() => { void reload(); }, [reload]);
  const answerItemIds = new Set(notes.filter((note) => note.place === 'answer' && note.itemId).map((note) => note.itemId as string));
  return { notes, settings, reload, answerItemIds };
}

/** Which step is open, and the focus that follows a move. */
function useConductSteps() {
  const [stepIndex, setStepIndex] = useState(0);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [hideAnswered, setHideAnswered] = useState(false);
  const stepHeading = useRef<HTMLParagraphElement>(null);
  const focusStep = useRef(false);
  useEffect(() => {
    if (!overviewOpen && focusStep.current) { stepHeading.current?.focus(); focusStep.current = false; }
  }, [stepIndex, overviewOpen]);
  return {
    stepIndex, overviewOpen, setOverviewOpen, hideAnswered, setHideAnswered, stepHeading,
    openStep(index: number) { focusStep.current = true; setStepIndex(index); setOverviewOpen(false); },
    returnToStep() { focusStep.current = true; setOverviewOpen(false); },
  };
}

/** What the observer is typing: comments, feedback and the general information. */
function useConductDrafts(session: ChecklistSessionSummary) {
  const [comments, setComments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<FeedbackDraft>({ strengths: session.strengths ?? '', developmentAreas: session.developmentAreas ?? '', nextSteps: session.nextSteps ?? '', answers: readFeedbackAnswers(session) });
  const { strengths, developmentAreas, nextSteps, feedbackAnswers } = session;
  useEffect(() => {
    setFeedback({ strengths: strengths ?? '', developmentAreas: developmentAreas ?? '', nextSteps: nextSteps ?? '', answers: readFeedbackAnswers({ feedbackAnswers, strengths, developmentAreas, nextSteps }) });
  }, [strengths, developmentAreas, nextSteps, feedbackAnswers]);
  const [context, setContext] = useState<Record<string, string>>(session.contextValues ?? {});
  useEffect(() => setContext(session.contextValues ?? {}), [session.contextValues]);
  return { comments, setComments, feedback, setFeedback, context, setContext };
}

/** What is being saved, what went wrong and what the place capture said. */
function useConductStatus() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [geoNotice, setGeoNotice] = useState<GeoNotice>(null);
  // Blocks Back/Pause/Next while the visible step's own save/upload is still in flight. Lifted
  // up from the stepper (PR 319) since the bottom nav bar is a page-level element.
  const [cardBusy, setCardBusy] = useState(false);
  return { busy, setBusy, error, setError, conflict, setConflict, geoNotice, setGeoNotice, cardBusy, setCardBusy, navigationLocked: busy || cardBusy };
}

export function useConductState(session: ChecklistSessionSummary, instanceId: string) {
  const voice = useConductVoice(instanceId);
  const steps = useConductSteps();
  const drafts = useConductDrafts(session);
  const status = useConductStatus();
  return { voice, steps, drafts, status };
}
