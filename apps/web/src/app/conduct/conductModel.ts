import { ApiClientError } from '../../shared/apiClient.js';
import { getConductChecklistSession } from '../../shared/api/checklistSessions.js';
import type { ChecklistInstanceSummary, ChecklistSessionSummary } from '../../shared/api/types.js';
import { readInstance } from '../../shared/offline/checklistOffline.js';

export type ConductData = { session: ChecklistSessionSummary; instance: ChecklistInstanceSummary };

/**
 * Shared mutation-error handling for every session/item action on this screen (transitions, item
 * results/skip/photo, structured feedback): a 409 always means the caller's local copy of the
 * session/instance is stale, so it's routed to `onConflict` instead of the generic error message,
 * regardless of which specific call raised it.
 */
export async function runMutation(
  fn: () => Promise<unknown>,
  handlers: { setBusy: (busy: boolean) => void; setError: (message: string | null) => void; onConflict: () => void; fallbackMessage: string },
) {
  handlers.setBusy(true);
  handlers.setError(null);
  try {
    await fn();
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 409) {
      handlers.onConflict();
    } else {
      handlers.setError(err instanceof ApiClientError ? err.message : handlers.fallbackMessage);
    }
  } finally {
    handlers.setBusy(false);
  }
}

/**
 * PR 297/319: mobile-first "Observer conducts a session" screen, reached from its own route
 * (`/instructor/checklists/sessions/:id`, PR 319 -- previously embedded as a tab inside
 * InstructorChecklistReviewsPage). A session and its underlying ChecklistInstance are separate id
 * spaces (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md) -- item results/skip/photo all
 * go through the instance, the lifecycle (start/pause/resume/complete) and structured feedback
 * through the session.
 */
/** Complete is open once every required criterion is answered, or always on a checklist that allows finishing incomplete (PR 330). */
export function canCompleteSession(status: string, allowFinishIncomplete: boolean, completedRequired: number, requiredCount: number) {
  return status === 'in_progress' && (allowFinishIncomplete || completedRequired === requiredCount);
}

export async function fetchConductData(sessionId: string): Promise<ConductData> {
  const session = await getConductChecklistSession(sessionId);
  const instance = await readInstance(session.instanceId);
  return { session, instance };
}

/**
 * PR 319: the criterion stepper's step space is every checklist item plus one trailing
 * "structured feedback" step -- pure and unit-testable on its own so the stepping logic doesn't
 * need a full interactive render to verify (this file's other components are driven by
 * `renderToStaticMarkup`, which can't click through steps).
 */
export function resolveConductStep(itemCount: number, requestedIndex: number, hasContext = false, hasFeedback = true) {
  const totalSteps = itemCount + (hasFeedback ? 1 : 0) + (hasContext ? 1 : 0);
  const boundedIndex = Math.min(Math.max(requestedIndex, 0), totalSteps - 1);
  const itemIndex = boundedIndex - (hasContext ? 1 : 0);
  return {
    boundedIndex,
    itemIndex,
    totalSteps,
    isContextStep: hasContext && boundedIndex === 0,
    isFeedbackStep: hasFeedback && boundedIndex === totalSteps - 1,
    isLastStep: boundedIndex === totalSteps - 1,
  };
}

export function formatElapsed(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}
