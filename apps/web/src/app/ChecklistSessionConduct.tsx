import type { TFunction } from 'i18next';
import { PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { ConductBody, ConductConflict } from './conduct/ConductBody.js';
import { fetchConductData, type ConductData } from './conduct/conductModel.js';
import { conductView, type ConductProps } from './conduct/conductView.js';
import { useConductState } from './conduct/useConductState.js';

export { completeBlockMessage } from '../shared/checklistBlockMessage.js';
export { canCompleteSession, fetchConductData, formatElapsed, resolveConductStep, runMutation } from './conduct/conductModel.js';
export { captureLocationBestEffort, describeGeoNotice, type GeoNotice, type LocationCaptureOutcome } from './conduct/location.js';

/**
 * PR 297/319: mobile-first "Observer conducts a session" screen, reached from its own route
 * (`/instructor/checklists/sessions/:id`, PR 319 -- previously embedded as a tab inside
 * InstructorChecklistReviewsPage). A session and its underlying ChecklistInstance are separate id
 * spaces (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md) -- item results/skip/photo all
 * go through the instance, the lifecycle (start/pause/resume/complete) and structured feedback
 * through the session.
 */
export function ChecklistSessionConduct({ sessionId, onBack, t }: { sessionId: string; onBack: () => void; t: TFunction }) {
  const { state, reload, mutate } = useAsyncData<ConductData>(
    () => fetchConductData(sessionId),
    [sessionId],
    {
      unauthenticated: t('checklistSessions.conduct.sessionExpired', 'Your session expired. Sign in again.'),
      notFound: t('checklistSessions.conduct.notFound', 'This session no longer exists or you no longer have access to it.'),
      error: t('checklistSessions.conduct.loadError', 'Unable to load this session.'),
    },
  );

  if (state.status === 'loading') {
    return <PageState message={t('checklistSessions.conduct.loading', 'Loading your sessions...')} variant="loading" />;
  }
  if (state.status === 'unauthenticated' || state.status === 'notFound' || state.status === 'error') {
    return <PageState title={t('checklistSessions.conduct.title', 'Sessions')} message={state.message} variant="error" />;
  }

  return <ConductScreen data={state.data} onBack={onBack} onReload={reload} onMutate={mutate} t={t} />;
}

export function ConductScreen(props: ConductProps) {
  const { session, instance } = props.data;
  const state = useConductState(session, instance.id);
  const checklist = instance.checklist;
  if (!checklist) return null;
  const view = conductView(props, state, checklist);
  return state.status.conflict ? <ConductConflict v={view} /> : <ConductBody v={view} />;
}
