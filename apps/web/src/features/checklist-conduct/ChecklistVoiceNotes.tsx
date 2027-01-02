import type { TFunction } from 'i18next';

import type { ChecklistVoiceKind, ChecklistVoiceNote, ChecklistVoiceSettings } from '../../shared/api/checklists.js';
import { SavedVoiceNote } from './ChecklistSavedVoiceNote.js';
import { ChecklistVoicePreview, ChecklistVoiceRecordBar } from './ChecklistVoiceControls.js';
import { canRecordVoice, VOICE_MAX_MS, VOICE_PER_COMMENT, VOICE_WARN_MS, type ChecklistVoiceApi } from './checklistVoice.js';
import { useVoiceRecorder, type VoicePhase } from './useVoiceRecorder.js';

/** What may be recorded here: the server's limits, narrowed by the organization's and the checklist's settings. */
function voiceLimits(settings: ChecklistVoiceSettings | undefined) {
  if (!settings) return { maxMs: VOICE_MAX_MS, perComment: VOICE_PER_COMMENT, mayRecord: true };
  return {
    maxMs: Math.min(settings.maxSeconds * 1000, VOICE_MAX_MS),
    perComment: Math.min(settings.perComment, VOICE_PER_COMMENT),
    mayRecord: settings.voiceNotes,
  };
}

const recordButtonId = (kind: ChecklistVoiceKind | undefined, itemId: string | null) => `voice-${kind?.field ?? kind?.place ?? 'answer'}-${itemId ?? 'summary'}`;

function VoiceProblem({ problem, onRetry, t }: { problem: string; onRetry: (() => void) | null; t: TFunction }) {
  return (
    <p role="alert" style={{ color: 'var(--color-danger)', margin: 0 }}>
      {problem}
      {onRetry && (
        <>{' '}<button className="ds-button ds-button--secondary ds-button--sm" onClick={onRetry} style={{ minHeight: 44 }} type="button">{t('voiceNote.retry', 'Try again')}</button></>
      )}
    </p>
  );
}

const canStartAgain = (phase: VoicePhase, supported: boolean, editable: boolean, full: boolean) => phase.kind === 'idle' && supported && editable && !full;

/** What the phase of the recording means for the screen. */
function phaseView(phase: VoicePhase, left: number) {
  const recording = phase.kind === 'recording';
  return {
    recording,
    warning: recording && left <= VOICE_WARN_MS,
    busy: phase.kind === 'starting' || phase.kind === 'uploading',
    mayPress: phase.kind === 'idle' || recording || phase.kind === 'starting',
    preview: phase.kind === 'preview' || phase.kind === 'uploading' ? phase : null,
  };
}

type ListProps = {
  api: ChecklistVoiceApi; instanceId: string; notes: ChecklistVoiceNote[]; editable: boolean; busy: boolean;
  removing: string | null; onRemove: (note: ChecklistVoiceNote) => void; t: TFunction;
};

function SavedVoiceList({ api, instanceId, notes, editable, busy, removing, onRemove, t }: ListProps) {
  if (notes.length === 0) return null;
  return (
    <ul style={{ display: 'grid', gap: 8, margin: 0, padding: 0 }}>
      {notes.map((note, index) => (
        <SavedVoiceNote api={api} busy={removing === note.id || busy} editable={editable} index={index} instanceId={instanceId} key={note.id} note={note} onRemove={() => onRemove(note)} t={t} />
      ))}
    </ul>
  );
}

/**
 * PR 510: "Record sound" next to the dictation of a comment. Records with a timer and a warning before the limit, lets the person
 * listen before sending (and record again), then stores it through `api`. A recording counts as the explanation of an answer.
 * Not drawn where the browser cannot record; the comment stays a plain text field.
 */
export function ChecklistVoiceNotes({ api, instanceId, itemId, notes, editable, onChanged, t, settings, kind }: {
  api: ChecklistVoiceApi; instanceId: string; itemId: string | null; notes: ChecklistVoiceNote[]; editable: boolean; onChanged: () => void; t: TFunction;
  /** PR 511: what the organization and the checklist allow. Without it the limits of the server apply and recording is offered. */
  settings?: ChecklistVoiceSettings;
  /** PR 512: the comment of an answer (default), a reviewer's comment or one of the session's closing texts (no criterion). */
  kind?: ChecklistVoiceKind;
}) {
  const { maxMs, perComment, mayRecord } = voiceLimits(settings);
  const voice = useVoiceRecorder({ api, instanceId, itemId, kind, maxMs, perComment, onChanged, t });
  const { phase, elapsed, problem, hint, removing } = voice;
  const supported = canRecordVoice();
  const full = notes.length >= perComment;

  if ((!supported || !mayRecord) && notes.length === 0) return null;
  const left = maxMs - elapsed;
  const { recording, warning, busy, mayPress, preview } = phaseView(phase, left);

  return (
    <div aria-label={t('voiceNote.group', 'Voice recordings')} role="group" style={{ display: 'grid', gap: 8, marginTop: 8, minWidth: 0 }}>
      <SavedVoiceList api={api} busy={busy} editable={editable} instanceId={instanceId} notes={notes} onRemove={(note) => void voice.remove(note)} removing={removing} t={t} />
      {editable && supported && mayRecord && mayPress && (
        <ChecklistVoiceRecordBar busy={busy} elapsed={elapsed} full={full} id={recordButtonId(kind, itemId)}
          maxMs={maxMs} onStart={() => void voice.start()} onStop={voice.stop} perComment={perComment} recording={recording} t={t} />
      )}
      <span className="ui-visually-hidden" role="status">{recording ? t('voiceNote.recording', 'Recording is on, speak') : ''}</span>
      {warning && <p role="alert" style={{ color: 'var(--color-warning, var(--color-danger))', margin: 0 }}>{t('voiceNote.warning', 'The recording stops in {{seconds}} s.', { seconds: Math.max(0, Math.ceil(left / 1000)) })}</p>}
      {mayRecord && preview && (
        <ChecklistVoicePreview full={full} onDiscard={voice.discard} onRerecord={() => void voice.start()} onSend={() => void voice.send()}
          recording={preview.recording} sending={preview.kind === 'uploading'} t={t} url={preview.url} />
      )}
      {hint && <p className="admin-form__hint" role="note" style={{ margin: 0 }}>{t('voiceNote.hint', 'The recording is saved in the checklist, so the reviewer can listen to it.')}</p>}
      {problem && <VoiceProblem onRetry={canStartAgain(phase, supported, editable, full) ? () => void voice.start() : null} problem={problem} t={t} />}
    </div>
  );
}
