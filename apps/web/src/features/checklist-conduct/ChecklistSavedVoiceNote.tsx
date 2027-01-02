import { useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistVoiceNote } from '../../shared/api/checklists.js';
import { useProtectedImage } from '../../shared/useProtectedImage.js';
import { formatVoiceClock, type ChecklistVoiceApi } from './checklistVoice.js';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** One saved recording: the sound is fetched through the API (no public link) and played by the native controls (pause, seek, keyboard). */
export function SavedVoiceNote({ api, instanceId, note, index, editable, busy, onRemove, t }: {
  api: ChecklistVoiceApi; instanceId: string; note: ChecklistVoiceNote; index: number; editable: boolean; busy: boolean; onRemove: () => void; t: TFunction;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [speed, setSpeed] = useState(1);
  const sound = useProtectedImage(() => api.blob(instanceId, note.id), note.createdAt);
  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = speed; }, [speed, sound.url]);
  const label = t('voiceNote.saved', 'Voice recording {{n}} ({{time}})', { n: index + 1, time: formatVoiceClock(note.durationMs) });
  return (
    <li style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 8, listStyle: 'none' }}>
      {sound.status === 'ready' ? (
        <audio aria-label={label} controls preload="metadata" ref={audioRef} src={sound.url} style={{ maxWidth: '100%', minWidth: 0 }} />
      ) : sound.status === 'error' ? (
        <>
          <span role="alert" style={{ color: 'var(--color-danger)' }}>{t('voiceNote.loadError', 'The recording could not be loaded.')}</span>
          <button className="ds-button ds-button--secondary ds-button--sm" onClick={sound.retry} style={{ minHeight: 44 }} type="button">{t('voiceNote.retry', 'Try again')}</button>
        </>
      ) : <span>{label}…</span>}
      {sound.status === 'ready' && (
        <label style={{ alignItems: 'center', display: 'inline-flex', fontSize: 13, gap: 6 }}>
          <span>{t('voiceNote.speed', 'Speed')}</span>
          <select aria-label={t('voiceNote.speedFor', 'Playback speed of recording {{n}}', { n: index + 1 })} className="ds-input" onChange={(event) => setSpeed(Number(event.target.value))} style={{ minHeight: 44, width: 'auto' }} value={speed}>
            {SPEEDS.map((value) => <option key={value} value={value}>{`${value}×`}</option>)}
          </select>
        </label>
      )}
      {editable && (
        <button aria-label={t('voiceNote.deleteFor', 'Delete recording {{n}}', { n: index + 1 })} className="ds-button ds-button--secondary ds-button--sm" disabled={busy} onClick={onRemove} style={{ minHeight: 44 }} type="button">
          {t('voiceNote.delete', 'Delete')}
        </button>
      )}
    </li>
  );
}
