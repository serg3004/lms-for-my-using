import { useCallback, useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistVoiceKind, ChecklistVoiceNote } from '../../shared/api/checklists.js';
import { readStored, writeStored } from '../../shared/dictation.js';
import { startVoiceRecording, VOICE_HINT_KEY, VOICE_MIN_MS, type ChecklistVoiceApi, type VoiceRecording, type VoiceSession } from './checklistVoice.js';
import { deleteProblem, recordingProblem, uploadProblem } from './voiceProblems.js';

export type VoicePhase =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'recording' }
  | { kind: 'preview'; recording: VoiceRecording; url: string }
  | { kind: 'uploading'; recording: VoiceRecording; url: string };

type Options = {
  api: ChecklistVoiceApi; instanceId: string; itemId: string | null; kind?: ChecklistVoiceKind;
  maxMs: number; perComment: number; onChanged: () => void; t: TFunction;
};

/** The recording on this device: its phase, the clock and the microphone, which is released when the screen is left. */
function useRecording(maxMs: number, t: TFunction) {
  const [phase, setPhase] = useState<VoicePhase>({ kind: 'idle' });
  const [elapsed, setElapsed] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const session = useRef<VoiceSession | null>(null);

  // The timer only reads the clock; the stop at the limit is the same call as the button.
  useEffect(() => {
    if (phase.kind !== 'recording') return undefined;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const ms = Date.now() - startedAt;
      setElapsed(ms);
      if (ms >= maxMs) session.current?.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase.kind, maxMs]);
  // Leaving the screen releases the microphone and the preview.
  useEffect(() => () => { session.current?.cancel(); }, []);
  const previewUrl = phase.kind === 'preview' || phase.kind === 'uploading' ? phase.url : null;
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const start = useCallback(async () => {
    setProblem(null);
    setElapsed(0);
    setPhase({ kind: 'starting' });
    try {
      const next = await startVoiceRecording();
      session.current = next;
      if (readStored(VOICE_HINT_KEY) === null) { writeStored(VOICE_HINT_KEY, '1'); setHint(true); }
      setPhase({ kind: 'recording' });
      const recording = await next.result;
      session.current = null;
      if (recording.durationMs < VOICE_MIN_MS) { setProblem(t('voiceNote.tooShort', 'The recording is too short. Hold on a little longer and speak.')); setPhase({ kind: 'idle' }); return; }
      setPhase({ kind: 'preview', recording, url: URL.createObjectURL(recording.blob) });
    } catch (error) {
      session.current = null;
      setProblem(recordingProblem(error, t));
      setPhase({ kind: 'idle' });
    }
  }, [t]);

  const stop = () => session.current?.stop();
  const discard = () => { setProblem(null); setHint(false); setPhase({ kind: 'idle' }); };

  return { phase, setPhase, elapsed, problem, setProblem, hint, setHint, start, stop, discard };
}

/** Recording, sending and deleting the sound of one comment. */
export function useVoiceRecorder({ api, instanceId, itemId, kind, maxMs, perComment, onChanged, t }: Options) {
  const recorder = useRecording(maxMs, t);
  const { phase, setPhase, setProblem, setHint } = recorder;
  const [removing, setRemoving] = useState<string | null>(null);

  async function send() {
    if (phase.kind !== 'preview') return;
    const current = phase;
    setProblem(null);
    setPhase({ kind: 'uploading', recording: current.recording, url: current.url });
    try {
      await api.upload(instanceId, itemId, current.recording.blob, Math.min(current.recording.durationMs, maxMs), undefined, kind);
      setPhase({ kind: 'idle' });
      setHint(false);
      onChanged();
    } catch (error) {
      setProblem(uploadProblem(error, t, perComment));
      setPhase({ kind: 'preview', recording: current.recording, url: current.url });
    }
  }
  async function remove(note: ChecklistVoiceNote) {
    setProblem(null);
    setRemoving(note.id);
    try {
      await api.remove(instanceId, note.id);
      onChanged();
    } catch (error) {
      setProblem(deleteProblem(error, t));
    } finally {
      setRemoving(null);
    }
  }

  return { ...recorder, removing, send, remove };
}
