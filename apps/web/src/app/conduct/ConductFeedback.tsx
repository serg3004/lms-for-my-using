import { conductVoiceApi } from '../conductVoiceApi.js';
import type { ConductView } from './conductView.js';
import { StructuredFeedback } from './StructuredFeedback.js';

/** The feedback form with the state of this screen. */
export function ConductFeedback({ v, editable }: { v: ConductView; editable: boolean }) {
  const { voice, drafts, status, instance } = v;
  return <StructuredFeedback
    appearance={v.checklist.appearance}
    session={v.session}
    busy={status.busy}
    draft={drafts.feedback}
    onDraftChange={drafts.setFeedback}
    onBusyChange={status.setCardBusy}
    onSaved={v.updateSession}
    onConflict={v.onConflict}
    dictation={voice.settings.dictation}
    voice={{ api: conductVoiceApi, instanceId: instance.id, notes: voice.notes, settings: voice.settings, editable, onChanged: () => void voice.reload() }}
    t={v.t}
  />;
}
