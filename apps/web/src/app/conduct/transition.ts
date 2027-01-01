import type { TFunction } from 'i18next';
import { ApiClientError } from '../../shared/apiClient.js';
import { transitionChecklistSession } from '../../shared/api/checklistSessions.js';
import type { ChecklistSessionSummary } from '../../shared/api/types.js';
import { completeBlockMessage } from '../../shared/checklistBlockMessage.js';
import { requireSynced } from '../../shared/offline/checklistOffline.js';
import { runMutation, type ConductData } from './conductModel.js';
import { captureLocationBestEffort, describeGeoNotice, type GeoNotice, type LocationCaptureOutcome } from './location.js';

export type Action = 'start' | 'pause' | 'resume' | 'complete';

export type TransitionHandlers = {
  setBusy: (busy: boolean) => void;
  setError: (message: string | null) => void;
  setGeoNotice: (notice: GeoNotice) => void;
  onConflict: () => void;
  onMutate: (updater: (data: ConductData) => ConductData) => void;
  t: TFunction;
};

async function takePlace(session: ChecklistSessionSummary, point: 'start' | 'end', { setGeoNotice, t }: TransitionHandlers): Promise<LocationCaptureOutcome> {
  const outcome = await captureLocationBestEffort(session.id, point, session.locationCapturePolicy);
  setGeoNotice(describeGeoNotice(outcome, session.locationCapturePolicy, t));
  return outcome;
}

/** Sends the transition; a refusal to complete that has its own explanation is shown and stops here. */
async function send(session: ChecklistSessionSummary, action: Action, key: string, { setError, t }: TransitionHandlers) {
  try {
    return await transitionChecklistSession(session.id, action, session.version, key);
  } catch (err) {
    const known = action === 'complete' && err instanceof ApiClientError ? completeBlockMessage(err.message, t) : null;
    if (!known) throw err;
    setError(known);
    return null;
  }
}

async function perform(session: ChecklistSessionSummary, action: Action, key: string, handlers: TransitionHandlers) {
  const { setError, onMutate, t } = handlers;
  const required = session.locationCapturePolicy === 'required';
  if (action === 'complete') await requireSynced(session.instanceId);
  // Stage 27.18: where the place is required, it is taken BEFORE the check is sent and a refusal stops the sending.
  if (action === 'complete' && required && await takePlace(session, 'end', handlers) !== 'captured') {
    setError(t('checklistSessions.conduct.geoRequiredBlock', 'The check cannot be sent without the place. Allow the location in the browser and press Complete again, or ask an administrator to record the place.'));
    return;
  }
  const updated = await send(session, action, key, handlers);
  if (!updated) return;
  if (action === 'start') await takePlace(session, 'start', handlers);
  if (action === 'complete' && !required) await takePlace(session, 'end', handlers);
  // Merges the transition's own response into local state instead of a full onReload() --
  // a network reload flips the parent's AsyncDataState back to 'loading', which early-returns
  // and unmounts this whole screen (losing stepIndex, busy, geoNotice) for the split second
  // the refetch is in flight. Same fix as the criterion-level mutations. The transition
  // endpoint returns the bare ChecklistSession row (no joined checklist/learner/observer/
  // result), so those projected fields -- which a lifecycle transition never changes -- come
  // from the previous session, not the response.
  onMutate((current) => ({ ...current, session: { ...current.session, ...updated } }));
}

export async function transitionSession(session: ChecklistSessionSummary, action: Action, handlers: TransitionHandlers) {
  const key = crypto.randomUUID();
  await runMutation(
    () => perform(session, action, key, handlers),
    { setBusy: handlers.setBusy, setError: handlers.setError, onConflict: handlers.onConflict, fallbackMessage: handlers.t('checklistSessions.conduct.saveError', 'Unable to save.') },
  );
}
